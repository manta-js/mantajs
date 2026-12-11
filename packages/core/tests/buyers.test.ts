import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import { buyerRouteMiddlewares, withBuyerCompanies } from "../src/lib/buyers";

test("Buyer prefix mirrors native customer validation without delete or groups", () => {
  const routes = buyerRouteMiddlewares.map((route) => [
    route.matcher,
    [route.method ?? []].flat().join(","),
  ]);
  const has = (matcher: string, method: string) =>
    routes.some(([m, methods]) => m === matcher && methods.includes(method));
  assert.ok(has("/admin/b2b/buyers", "GET"));
  const wildcard = buyerRouteMiddlewares.find(route => route.matcher === "/admin/b2b/buyers/{*splat}");
  assert.ok(wildcard?.middlewares?.some((middleware: any) => middleware.policies?.some((policy: any) => policy.resource === "customer" && policy.operation === "read")), "native Customer read policy guards direct Buyer detail routes");
  assert.ok(!has("/admin/b2b/buyers", "POST"), "Buyers are created through a Company");
  assert.ok(has("/admin/b2b/buyers/:id", "GET"));
  assert.ok(has("/admin/b2b/buyers/:id", "POST"));
  assert.ok(!has("/admin/b2b/buyers/:id", "DELETE"));
  assert.ok(has("/admin/b2b/buyers/:id/addresses/:address_id", "DELETE"));
  assert.ok(routes.every(([m]) => !String(m).includes("customer-groups")));
  assert.ok(routes.every(([m]) => String(m).startsWith("/admin/b2b/buyers")));
});

test("Buyer rows list every Company link with its state", async () => {
  const scope = {
    resolve: () => ({
      listBuyers: async ({ customer_id }: any) => {
        assert.deepEqual(customer_id, ["cus_1", "cus_2"]);
        return [
          { id: "bb_1", company_id: "co_b", customer_id: "cus_1", active: false },
          { id: "bb_2", company_id: "co_a", customer_id: "cus_1", active: true },
        ];
      },
      listCompanies: async () => [
        { id: "co_a", name: "Acme", status: "active" },
        { id: "co_b", name: "Bolt", status: "suspended" },
      ],
    }),
  } as any;
  const rows = await withBuyerCompanies(scope, [{ id: "cus_1" }, { id: "cus_2" }]);
  assert.deepEqual(rows[0].b2b_companies, [
    { buyer_id: "bb_2", company_id: "co_a", name: "Acme", available: true, status: "active", active: true },
    { buyer_id: "bb_1", company_id: "co_b", name: "Bolt", available: true, status: "suspended", active: false },
  ]);
  assert.deepEqual(rows[1].b2b_companies, []);
});

test("the Buyer picker lists customers outside the active Buyers of the Company", async () => {
  const { GET } = await import(
    "../src/api/admin/b2b/companies/[company_id]/buyer-candidates/route.ts"
  );
  const calls: any[] = [];
  const scope = {
    resolve: (key: string) =>
      key === "remoteQuery"
        ? async (query: any) => {
            calls.push(query);
            return { rows: [{ id: "cus_2" }], metadata: { count: 1, skip: 0, take: 20 } };
          }
        : {
            retrieveCompany: async (id: string) => {
              calls.push(["retrieveCompany", id]);
              return { id };
            },
            listBuyers: async (filters: any) =>
              filters.company_id
                ? [{ customer_id: "cus_1" }]
                : [{ id: "bb_2", company_id: "co_b", customer_id: "cus_2", active: true }],
            listCompanies: async () => [{ id: "co_b", name: "Bolt", status: "active" }],
          },
  };
  let body: any;
  const headers: Record<string, string> = {};
  await GET(
    {
      scope,
      params: { company_id: "co_a" },
      filterableFields: { q: "ann", $and: [{ email: "a@x" }] },
      queryConfig: { fields: ["id", "email"], pagination: { skip: 0, take: 20 } },
    } as any,
    {
      setHeader: (k: string, v: string) => (headers[k] = v),
      json: (b: any) => (body = b),
    } as any,
  );
  assert.deepEqual(calls[0], ["retrieveCompany", "co_a"]);
  // Remote query objects nest the variables under the entry point.
  const find = (node: any): any =>
    node && typeof node === "object"
      ? (node.filters ?? Object.values(node).map(find).find(Boolean))
      : undefined;
  const filters = find(calls[1]);
  assert.equal(filters.q, "ann");
  assert.deepEqual(filters.$and, [{ email: "a@x" }, { id: { $nin: ["cus_1"] } }]);
  assert.equal(headers["Cache-Control"], "private, no-store");
  assert.equal(body.count, 1);
  assert.equal(body.customers[0].b2b_companies[0].company_id, "co_b");
});

test("the Buyer picker runs native customer list validation behind customer read", async () => {
  const { default: middlewares } = await import("../src/api/middlewares.ts");
  const chain = (middlewares as any).routes
    .filter(
      (r: any) =>
        r.matcher === "/admin/b2b/companies/:company_id/buyer-candidates" &&
        (r.methods ?? []).includes("GET"),
    )
    .flatMap((r: any) => r.middlewares);
  const policies = chain.flatMap((m: any) => m.policies ?? []);
  assert.ok(
    policies.some((p: any) => p.resource === "customer" && p.operation === "read"),
  );
  const { adminCustomerRoutesMiddlewares } = await import(
    "@medusajs/medusa/api/admin/customers/middlewares"
  );
  const native = adminCustomerRoutesMiddlewares.find(
    (r) => r.matcher === "/admin/customers" && [r.method ?? []].flat().includes("GET"),
  )!;
  // The same native query validation instances, not a copy.
  for (const middleware of native.middlewares ?? [])
    assert.ok(chain.includes(middleware), middleware.name);
});

test("Buyer decoration preserves native account state without inferring it from membership", async () => {
  const scope = { resolve: () => ({ listBuyers: async () => [{ id: "membership", customer_id: "guest", company_id: "company", active: true }], listCompanies: async () => [{ id: "company", name: "Company", status: "active" }] }) } as any;
  const [customer] = await withBuyerCompanies(scope, [{ id: "guest", has_account: false, first_name: "Guest", last_name: "Buyer" }]);
  assert.equal(customer.has_account, false); assert.equal(customer.first_name, "Guest");
  assert.equal(customer.b2b_companies[0].active, true);
  assert.equal("invitation_status" in customer, false);
});

test("Company member invitation projection is bounded, Company-scoped and separate from account registration", async () => {
  const { buyers } = await import("../src/lib/admin.ts");
  const calls: any[] = [];
  const customer = { id: "guest", email: " Guest@Example.test ", first_name: "Guest", last_name: "Buyer", has_account: false, created_at: "2026-01-01" };
  const scope = { resolve: (key: string) => key === "b2b_core" ? {
    retrieveCompany: async () => ({ id: "company" }),
    listAndCountBuyers: async (filters: any, config: any) => { assert.deepEqual(filters, { company_id: "company", active: true }); assert.equal(config.take, 1); assert.equal(config.skip, 2); return [[{ id: "buyer", company_id: "company", customer_id: "guest", active: true }], 11]; },
  } : key === "customer" ? { listCustomers: async (_filters: any, config: any) => { assert.ok(config.select.includes("has_account")); assert.ok(config.select.includes("created_at")); return [customer]; } } : {
    raw: async (sql: string, params: any[]) => {
      calls.push([sql, params]); assert.match(sql, /join lateral/); assert.match(sql, /limit 1/);
      assert.match(sql, /accepted_customer_id = target.customer_id/); assert.match(sql, /status <> 'accepted'/);
      assert.doesNotMatch(sql, /token_hash|delivery_error/);
      return { rows: [{ customer_id: "guest", status: "pending", expires_at: new Date(Date.now() + 60000) }] };
    },
  } } as any;
  let response: any;
  await buyers({ scope, method: "GET", params: { company_id: "company" }, query: { limit: "1", offset: "2" } } as any, { json(value: any) { response = value; } } as any);
  assert.equal(calls.length, 1); assert.deepEqual(calls[0][1], [["guest"], ["guest@example.test"], "company"]);
  assert.equal(response.buyers[0].customer.has_account, false); assert.equal(response.buyers[0].invitation_status, "pending");
  assert.equal(response.count, 11); assert.equal(response.limit, 1); assert.equal(response.offset, 2);
});
test("expired pending member invitation is shown as expired and an empty page avoids the database", async () => {
  const { buyerInvitationStatuses } = await import("../src/lib/buyer-invitation-status.ts");
  let calls = 0;
  const scope = { resolve: () => ({ raw: async () => { calls++; return { rows: [{ customer_id: "guest", status: "pending", expires_at: new Date(0) }] }; } }) } as any;
  const statuses = await buyerInvitationStatuses(scope, "company", [{ id: "guest", email: "guest@example.test" }]);
  assert.equal(statuses.get("guest"), "expired");
  await buyerInvitationStatuses(scope, "company", []); assert.equal(calls, 1);
});

test("Company Buyer search reaches the database before count and pagination", async () => {
 const { buyers } = await import("../src/lib/admin.js");
 const { RawQueryFragment } = await import("@medusajs/framework/mikro-orm/core");
 let response: any;
 await buyers({ method: "GET", params: { company_id: "company_A" }, query: { q: "Alex", limit: "10", offset: "20" }, scope: { resolve: () => ({
  retrieveCompany: async () => ({id: "company_A"}),
  listAndCountBuyers: async (filters: any, config: any) => {
   assert.equal(filters.company_id, "company_A"); assert.equal(filters.active, true);
   const key = Object.keys(filters).find(key => RawQueryFragment.getKnownFragment(key, false));
   assert.ok(key);
   const fragment = RawQueryFragment.getKnownFragment(key!, false)!;
   assert.match(fragment.sql, /c.id = .*customer_id/); assert.match(fragment.sql, /c.email ilike \?/);
   assert.deepEqual(fragment.params, ["%Alex%", "%Alex%", "%Alex%"]);
   assert.equal(config.take, 10); assert.equal(config.skip, 20);
   return [[], 23];
  }
 }) } } as any, { json: (body: any) => response = body } as any);
 assert.equal(response.count, 23); assert.equal(response.offset, 20); assert.deepEqual(response.buyers, []);
});

test("missing Company projection is explicit and never mistaken for a legitimate fallback-like name", async () => {
  const scope = { resolve: () => ({
    listBuyers: async () => [{ id: "missing", company_id: "missing_co", customer_id: "cus", active: true }, { id: "real", company_id: "real_co", customer_id: "cus", active: true }],
    listCompanies: async () => [{ id: "real_co", name: "Company unavailable", status: "active" }],
  }) } as any;
  const [customer] = await withBuyerCompanies(scope, [{ id: "cus" }]);
  assert.equal(customer.b2b_companies.find(row => row.company_id === "missing_co")?.available, false);
  assert.equal(customer.b2b_companies.find(row => row.company_id === "real_co")?.available, true);
  assert.equal(customer.b2b_companies.find(row => row.company_id === "real_co")?.name, "Company unavailable");
});
