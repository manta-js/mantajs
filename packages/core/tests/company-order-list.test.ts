import { orderSearchMetadata } from "./fixtures/order-search-metadata";
import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import { RawQueryFragment } from "@medusajs/framework/mikro-orm/core";
import { defaultAdminOrderFields } from "@medusajs/medusa/api/admin/orders/query-config";
import middlewares from "../src/api/middlewares";
import { GET as b2bOrdersRoute } from "../src/api/admin/b2b/orders/route";
import { GET as companyOrdersRoute } from "../src/api/admin/b2b/companies/[company_id]/orders/route";
import {
  companyOrderListQuery,
  companyOrders,
  listB2BOrders,
} from "../src/lib/company-order-list";

/** Fields requested by the native dashboard order list (QA5_NATIVE_R2). */
const dashboardFields =
  "id,status,created_at,email,display_id,custom_display_id,payment_status,fulfillment_status,total,currency_code,*customer,*sales_channel,*payment_collections,*shipping_address";

function matches(matcher: unknown, path: string) {
  if (matcher instanceof RegExp) return matcher.test(path);
  const pattern = String(matcher)
    .replace(/\*/g, ".*")
    .replace(/:[^/]+/g, "[^/]+");
  return new RegExp(`^${pattern}$`).test(path);
}

/**
 * Registered GET middlewares of a B2B order list: the Admin field guard and
 * the list route chain. Authentication and RBAC have their own tests.
 */
function listChain(path: string) {
  // defineMiddlewares() normalizes `method` into `methods`.
  const routes = (middlewares as any).routes as any[];
  const chain = routes
    .filter(
      (route) =>
        route.matcher === "/admin/*" ||
        (typeof route.matcher === "string" &&
          !route.matcher.includes("*") &&
          (route.methods ?? []).includes("GET") &&
          matches(route.matcher, path)),
    )
    .flatMap((route) => route.middlewares ?? []);
  assert.ok(chain.length > 1, `No list middleware for ${path}`);
  return chain;
}

async function request(
  path: string,
  query: Record<string, unknown>,
  authContext: unknown = { actor_type: "user", actor_id: "merchant_test" },
) {
  const req: any = {
    auth_context: authContext,
    method: "GET",
    originalUrl: path,
    path,
    query,
    params: {},
    allowed: [],
  };
  for (const middleware of listChain(path))
    await new Promise<void>((resolve, reject) => {
      Promise.resolve(
        middleware(req, {} as any, (error?: unknown) =>
          error ? reject(error) : resolve(),
        ),
      ).catch(reject);
    });
  return req;
}

function companySql(fragmentKeyHolder: Record<string, unknown>) {
  const fragment = RawQueryFragment.getKnownFragment(
    Object.keys(fragmentKeyHolder)[0],
    false,
  );
  assert.ok(fragment, "Company attribution must be a raw SQL predicate");
  return fragment;
}

test("B2B order list routes are served by the native list handlers", () => {
  assert.equal(b2bOrdersRoute, listB2BOrders);
  assert.equal(companyOrdersRoute, companyOrders);
});

test("native dashboard fields reach the order query with search, sort and Company scope", async () => {
  const req = await request("/admin/b2b/orders", {
    fields: dashboardFields,
    q: "acme",
    company_id: "bcomp_A",
    limit: "20",
    offset: "40",
    order: "-display_id",
  });
  req.scope = orderSearchMetadata().scope;
  assert.equal(req.filterableFields.company_id, "bcomp_A");
  const input = companyOrderListQuery(req, req.filterableFields.company_id);
  for (const field of [
    "id",
    "currency_code",
    "total",
    "email",
    "payment_status",
    "fulfillment_status",
    "custom_display_id",
    "customer.*",
    "sales_channel.*",
    "payment_collections.*",
    "shipping_address.*",
  ])
    assert.ok(input.fields.includes(field), `Missing requested field ${field}`);
  // Explicit fields replace the native defaults, as on GET /admin/orders.
  assert.ok(!input.fields.includes("metadata"));
  const { filters, skip, take, order } = input.variables;
  assert.deepEqual({ skip, take, order }, {
    skip: 40,
    take: 20,
    order: { display_id: "DESC", id: "ASC" },
  });
  // The actual native predicate factory supplies the native branch of q;
  // the extra Company/Customer OR stays inside the same scoped SQL selection.
  assert.equal("q" in filters, false);
  assert.ok(filters.$and[0].$and[0].$or[0].$or.length > 0);
  const search = companySql(filters.$and[0].$and[0].$or[1]);
  assert.match(search.sql, /search_company\.name ilike/);
  assert.deepEqual(search.params, Array(5).fill("%acme%"));
  const scope = companySql(filters.$and[1]);
  assert.match(scope.sql, /b2b_order_context[\s\S]*ctx\.company_id = \?/);
  assert.deepEqual(scope.params, ["bcomp_A"]);
  assert.deepEqual(filters.$and[2], { is_draft_order: false });
});

test("+fields keeps the native defaults; every Company order without company_id", async () => {
  const req = await request("/admin/b2b/orders", { fields: "+currency_code" });
  const input = companyOrderListQuery(req);
  for (const field of [...defaultAdminOrderFields, "currency_code"])
    assert.ok(input.fields.includes(field), `Missing field ${field}`);
  assert.equal(input.variables.take, 15);
  assert.deepEqual(input.variables.order, { created_at: "DESC", id: "ASC" });
  const scope = companySql(input.variables.filters.$and[1]);
  assert.match(scope.sql, /b2b_order_context/);
  assert.doesNotMatch(scope.sql, /company_id/);
});

test("native filters and the former B2B filters join the Company scope", async () => {
  const req = await request("/admin/b2b/orders", {
    status: ["pending"],
    customer_id: "cus_1",
    email: "buyer@example.com",
    display_id: "12",
    company_id: "bcomp_A",
  });
  const { filters } = companyOrderListQuery(req, "bcomp_A").variables;
  assert.deepEqual(filters.$and[0], {
    status: ["pending"],
    customer_id: "cus_1",
    email: "buyer@example.com",
    display_id: "12",
  });
  assert.deepEqual(companySql(filters.$and[1]).params, ["bcomp_A"]);
});

test("the nested Company list keeps the path Company and native fields", async () => {
  const req = await request("/admin/b2b/companies/bcomp_A/orders", {
    company_id: "bcomp_B",
    fields: "id,currency_code,*customer",
  });
  assert.equal("company_id" in req.filterableFields, false);
  const input = companyOrderListQuery(req, "bcomp_A");
  assert.ok(input.fields.includes("currency_code"));
  assert.ok(input.fields.includes("customer.*"));
  assert.deepEqual(companySql(input.variables.filters.$and[1]).params, ["bcomp_A"]);
});

test("cross-commerce expansions are refused on both B2B order lists", async () => {
  for (const path of ["/admin/b2b/orders", "/admin/b2b/companies/bcomp_A/orders"])
    for (const fields of [
      "id,customer.orders.id",
      "*customer.orders",
      "+b2b_context.company_id",
      "id,orders.id",
    ])
      await assert.rejects(
        request(path, { fields }),
        /cross order or customer relations/,
        `${path} ${fields}`,
      );
});

test("B2B order lists keep their page bounds", async () => {
  await assert.rejects(
    request("/admin/b2b/orders", { limit: "101" }),
    /limit between 1 and 100/,
  );
  await assert.rejects(request("/admin/b2b/orders", { limit: "0" }));
  await assert.rejects(
    request("/admin/b2b/companies/bcomp_A/orders", { limit: "101" }),
    /limit between 1 and 100/,
  );
  const req = await request("/admin/b2b/orders", { limit: "100" });
  assert.equal(companyOrderListQuery(req).variables.take, 100);
});

test("order-list leaf chains refuse anonymous and customer contexts before validation", async () => {
  for (const path of ["/admin/b2b/orders", "/admin/b2b/companies/bcomp_A/orders"])
    for (const auth of [null, { actor_type: "customer", actor_id: "buyer_A" }])
      await assert.rejects(request(path, { limit: "100" }, auth), /Merchant authentication required/);
});
