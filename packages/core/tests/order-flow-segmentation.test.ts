import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import { RawQueryFragment } from "@medusajs/framework/mikro-orm/core";
import {
  b2bOrderFlowResourceMatcher,
  guardB2BOrderFlowResource,
  guardFlowOrder,
  guardNativeOrderFlowResource,
  nativeOrderFlowResourceMatcher,
  orderFlowFilter,
  restrictOrderFlowList,
} from "../src/lib/order-flow-segmentation";
import { guardNativeOrderResource } from "../src/lib/native-segmentation";
import middlewares from "../src/api/middlewares";

const response = { setHeader() {} } as any;
async function run(middleware: any, req: any) {
  let continued = false;
  await middleware(req, response, (error?: unknown) => {
    if (error) throw error;
    continued = true;
  });
  return continued;
}
/**
 * Records listed in `company` belong to a Company order; those also listed in
 * `drafts` belong to a Company Draft and fail the confirmed-order predicate.
 */
function scope(company: string[] = [], contexts: string[] = [], drafts: string[] = []) {
  const sql: { query: string; bindings: unknown[] }[] = [];
  return {
    sql,
    scope: {
      resolve: (key: string) =>
        key === "b2b_core"
          ? {
              listOrderContexts: async ({ order_id }: any) =>
                contexts.includes(order_id) ? [{ order_id }] : [],
            }
          : {
              raw: async (query: string, bindings: string[]) => {
                sql.push({ query, bindings });
                const id = bindings[0];
                const confirmedOnly = /is_draft_order = false/.test(query);
                const hit = company.includes(id) && !(confirmedOnly && drafts.includes(id));
                return { rows: hit ? [{ id }] : [] };
              },
            },
    },
  };
}
const rejects404 = (promise: Promise<unknown>) =>
  assert.rejects(promise, (error: any) => error.type === "not_found");

test("native order flow records of Company orders answer 404", async () => {
  const s = scope(["ret_company", "pay_company", "ful_company", "pcol_company"]);
  for (const originalUrl of [
    "/admin/returns/ret_company",
    "/admin/returns/ret_company/receive/confirm",
    "/admin/RETURNS/ret_company",
    "/admin/payments/pay_company/capture",
    "/admin/payment-collections/pcol_company/mark-as-paid",
    "/admin/fulfillments/ful_company/cancel?segment=personal",
  ])
    await rejects404(
      run(guardNativeOrderFlowResource, {
        originalUrl,
        headers: { "x-b2b-scope": "personal" },
        scope: s.scope,
      }),
    );
  assert.equal(
    await run(guardNativeOrderFlowResource, {
      originalUrl: "/admin/claims/claim_personal/request",
      scope: s.scope,
    }),
    true,
  );
  assert.equal(s.sql.at(-1)!.bindings[0], "claim_personal");
  assert.match(s.sql.at(-1)!.query, /from order_claim r/);
});

test("collection routes of order flows are not record IDs", async () => {
  const s = scope();
  for (const originalUrl of ["/admin/payments/payment-providers", "/admin/returns"])
    assert.equal(
      await run(guardNativeOrderFlowResource, { originalUrl, scope: s.scope }),
      true,
    );
  assert.equal(s.sql.length, 0);
  assert.ok(!nativeOrderFlowResourceMatcher.test("/admin/returns"));
  assert.ok(nativeOrderFlowResourceMatcher.test("/admin/Order-Changes/ordch_1"));
  assert.ok(b2bOrderFlowResourceMatcher.test("/admin/b2b/payments/pay_1/refund"));
});

test("the B2B flow prefix only reaches Company records", async () => {
  const s = scope(["ret_company"]);
  assert.equal(
    await run(guardB2BOrderFlowResource, {
      originalUrl: "/admin/b2b/returns/ret_company/receive",
      scope: s.scope,
    }),
    true,
  );
  for (const originalUrl of [
    "/admin/b2b/returns/ret_personal",
    "/admin/b2b/exchanges/exc_personal/request",
    "/admin/b2b/payments/pay_personal",
  ])
    await rejects404(run(guardB2BOrderFlowResource, { originalUrl, scope: s.scope }));
});

test("record lookups follow each flow to its orders", async () => {
  const s = scope();
  for (const originalUrl of [
    "/admin/payments/pay_1",
    "/admin/payment-collections/pcol_1",
    "/admin/fulfillments/ful_1/shipment",
    "/admin/order-changes/ordch_1",
  ])
    await run(guardNativeOrderFlowResource, { originalUrl, scope: s.scope });
  const [payment, collection, fulfillment, change] = s.sql.map((q) => q.query);
  assert.match(payment, /from payment r[\s\S]*r\.payment_collection_id/);
  // Medusa 2.22.5 links claim and exchange collections to their order through
  // order_payment_collection; the dedicated claim/exchange links are not
  // registered, so their tables do not exist.
  for (const query of [payment, collection]) {
    assert.match(query, /from order_payment_collection opc/);
    assert.doesNotMatch(query, /order_claim_payment_collection|order_exchange_payment_collection/);
  }
  assert.match(collection, /from payment_collection r[\s\S]*= r\.id/);
  assert.match(fulfillment, /order_fulfillment[\s\S]*return_fulfillment/);
  assert.match(change, /from order_change r[\s\S]*select r\.order_id/);
  for (const query of s.sql.map((q) => q.query)) {
    assert.match(query, /b2b_order_context ctx[\s\S]*ctx\.deleted_at is null/);
    // Native routes also hide records of Company orders pending attribution.
    assert.match(query, /b2b_order_placement placement[\s\S]*flow_order\.metadata->>'b2b_placement'/);
  }
  const b2b = scope();
  await run(guardB2BOrderFlowResource, {
    originalUrl: "/admin/b2b/payments/pay_1",
    scope: b2b.scope,
  }).catch(() => undefined);
  // The B2B prefix still requires the attribution itself.
  assert.doesNotMatch(b2b.sql[0].query, /b2b_order_placement/);
});

test("order flow lists are segmented after native validation", async () => {
  const req: any = { filterableFields: { order_id: "order_1", q: "x" } };
  assert.equal(await run(restrictOrderFlowList("returns", "personal"), req), true);
  const keys = Object.keys(req.filterableFields);
  assert.deepEqual(keys.slice(0, 2), ["order_id", "q"]);
  const raw = RawQueryFragment.getKnownFragment(keys[2], false)!;
  assert.match(String(raw.sql), /^not \(exists \(\s*select 1 from b2b_order_context/);
  assert.match(String(raw.sql), /or exists \(\s*select 1 from "order" flow_order/);
  assert.match(String(raw.sql), /placement\.customer_id is not distinct from flow_order\.customer_id/);
  const company = Object.keys(orderFlowFilter("payments", "company"))[0];
  const companySql = String(RawQueryFragment.getKnownFragment(company, false)!.sql);
  assert.match(companySql, /^exists/);
  assert.doesNotMatch(companySql, /b2b_order_placement/);
});

test("creations naming an order follow the order segment", async () => {
  // The SQL origin lookup also answers for an order pending its attribution
  // and for an attributed Company Draft.
  const s = scope(["order_company", "order_pending", "order_draft"], ["order_company"]);
  const body = (order_id?: string, target = s) => ({
    validatedBody: { order_id, type: "refund" },
    body: { order_id: "order_personal" },
    query: { order_id: "order_company" },
    headers: { "x-b2b-scope": "company" },
    scope: target.scope,
  });
  await rejects404(run(guardFlowOrder("personal"), body("order_company")));
  await rejects404(run(guardFlowOrder("personal"), body("order_draft")));
  assert.equal(await run(guardFlowOrder("personal"), body("order_personal")), true);
  assert.equal(await run(guardFlowOrder("personal"), body()), true);
  await rejects404(run(guardFlowOrder("personal"), body("order_pending")));
  assert.match(s.sql[0].query, /b2b_order_placement placement/);

  // The B2B prefix requires an attributed confirmed order, looked up in SQL.
  const b2b = scope(["order_company", "order_draft"], [], ["order_draft"]);
  assert.equal(await run(guardFlowOrder("company"), body("order_company", b2b)), true);
  for (const orderId of ["order_draft", "order_personal", "order_pending", undefined])
    await rejects404(run(guardFlowOrder("company"), body(orderId, b2b)));
  for (const { query } of b2b.sql) {
    assert.match(query, /o\.is_draft_order = false/);
    assert.match(query, /b2b_order_context ctx[\s\S]*ctx\.deleted_at is null/);
    assert.doesNotMatch(query, /b2b_order_placement/);
  }
});

test("B2B flow records of a Company Draft are read-only", async () => {
  const records = [
    "ret_draft",
    "claim_draft",
    "exc_draft",
    "ordch_draft",
    "pay_draft",
    "pcol_draft",
    "ful_draft",
  ];
  const s = scope([...records, "pcol_company", "ordch_company"], [], records);
  const urls = [
    "/admin/b2b/returns/ret_draft/request",
    "/admin/b2b/claims/claim_draft",
    "/admin/b2b/exchanges/exc_draft/inbound/items",
    "/admin/b2b/order-changes/ordch_draft",
    "/admin/b2b/payments/pay_draft/capture",
    "/admin/b2b/payment-collections/pcol_draft/mark-as-paid",
    "/admin/b2b/fulfillments/ful_draft/cancel",
  ];
  for (const originalUrl of urls) {
    for (const method of ["GET", "HEAD", "get"])
      assert.equal(
        await run(guardB2BOrderFlowResource, { method, originalUrl, scope: s.scope }),
        true,
        `${method} ${originalUrl}`,
      );
    for (const method of ["POST", "DELETE", "OPTIONS", undefined])
      await rejects404(
        run(guardB2BOrderFlowResource, {
          method,
          originalUrl: `${originalUrl}?method=GET`,
          headers: { "x-http-method-override": "GET", "x-b2b-scope": "company" },
          scope: s.scope,
        }),
      );
  }
  // Records of a confirmed Company order keep every method.
  for (const [method, originalUrl] of [
    ["POST", "/admin/b2b/payment-collections/pcol_company/mark-as-paid"],
    ["DELETE", "/admin/b2b/payment-collections/pcol_company"],
    ["POST", "/admin/b2b/order-changes/ordch_company"],
  ])
    assert.equal(
      await run(guardB2BOrderFlowResource, { method, originalUrl, scope: s.scope }),
      true,
      `${method} ${originalUrl}`,
    );
  const reads = s.sql.filter((q) => !/is_draft_order/.test(q.query));
  const writes = s.sql.filter((q) => /is_draft_order/.test(q.query));
  assert.ok(reads.length > 0 && writes.length > 0);
  for (const { query } of writes)
    assert.match(
      query,
      /ctx\.order_id in \([\s\S]*ctx_order\.id = ctx\.order_id and ctx_order\.is_draft_order = false/,
    );
});

test("native order edits are addressed by a personal order id", async () => {
  const company = scope(["order_company"], ["order_company"]).scope;
  await rejects404(
    run(guardNativeOrderResource, {
      originalUrl: "/admin/order-edits/order_company/confirm",
      scope: company,
    }),
  );
});

const routes = (middlewares as any).routes as any[];
const chain = (matcher: string, method: string) =>
  routes
    .filter((r) => r.matcher === matcher && (r.methods ?? []).includes(method))
    .flatMap((r) => r.middlewares);

test("order flow boundaries are registered on both prefixes", () => {
  for (const guard of [guardNativeOrderFlowResource, guardB2BOrderFlowResource])
    assert.ok(routes.some((r) => r.middlewares.includes(guard)), guard.name);
  for (const [path, method] of [
    ["/admin/returns", "GET"],
    ["/admin/claims", "GET"],
    ["/admin/exchanges", "GET"],
    ["/admin/payments", "GET"],
    ["/admin/b2b/returns", "GET"],
    ["/admin/b2b/claims", "GET"],
    ["/admin/b2b/exchanges", "GET"],
    ["/admin/b2b/payments", "GET"],
  ])
    assert.ok(
      chain(path, method).some((m) => m.name === "restrictOrderFlowListMiddleware"),
      `${method} ${path}`,
    );
  for (const path of [
    "/admin/returns",
    "/admin/claims",
    "/admin/exchanges",
    "/admin/payment-collections",
    "/admin/fulfillments",
    "/admin/order-edits",
    "/admin/b2b/returns",
    "/admin/b2b/claims",
    "/admin/b2b/exchanges",
    "/admin/b2b/payment-collections",
    "/admin/b2b/order-edits",
  ]) {
    const names = chain(path, "POST").map((m) => m.name);
    // Native body validation runs first on the B2B prefix too.
    if (path.startsWith("/admin/b2b"))
      assert.ok(
        names.indexOf("validateBody") < names.indexOf("guardFlowOrderMiddleware"),
        path,
      );
    assert.ok(names.includes("guardFlowOrderMiddleware"), `POST ${path}`);
  }
});

test("B2B fulfillments only mirror cancellation; plugin policies stay on order routes", () => {
  assert.ok(chain("/admin/b2b/fulfillments/:id/cancel", "POST").length > 0);
  assert.equal(chain("/admin/b2b/fulfillments", "POST").length, 0);
  assert.equal(chain("/admin/b2b/fulfillments/:id/shipment", "POST").length, 0);
});
