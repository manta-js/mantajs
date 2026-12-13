import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { RawQueryFragment } from "@medusajs/framework/mikro-orm/core";
import { MedusaModule } from "@medusajs/framework/modules-sdk";
import { assertBuyerOrderAccess, buyerOrderListFilters } from "../src/lib/buyer-order-participation";
import { companyOrderListMiddlewares, companyOrderListQuery } from "../src/lib/company-order-list";
import { SALES_SCOPE_KEY, withSalesFilter } from "../src/sales-scope";
import { POST as exportOrders } from "../src/api/admin/b2b/orders/export/route";

// Execute the actual bound SQL predicates with an independent SQL engine. No
// application-specific JS predicate substitutes for the participation query.
function compile(filters: Record<string, any>, alias: string): { sql: string; params: any[] } {
  const clauses: string[] = [], params: any[] = [];
  for (const [key, value] of Object.entries(filters)) {
    if (key === "$and") {
      for (const part of value) { const result = compile(part, alias); clauses.push(`(${result.sql})`); params.push(...result.params); }
    } else {
      const fragment = RawQueryFragment.getKnownFragment(key, false);
      if (fragment) {
        clauses.push(fragment.sql.replaceAll("[::alias::]", alias)); params.push(...fragment.params);
      } else if (key !== "q") {
        assert.ok(["id", "customer_id", "is_draft_order"].includes(key), `Unexpected native filter ${key}`);
        clauses.push(`${alias}.${key} = ?`); params.push(typeof value === "boolean" ? Number(value) : value);
      }
    }
  }
  return { sql: clauses.join(" and ") || "1 = 1", params };
}
function fixture(restricted = false, tracking = restricted) {
  const db = new DatabaseSync(":memory:");
  db.exec(`create table "order" (id text, customer_id text, is_draft_order integer);
    create table b2b_order_context(order_id text, company_id text, customer_id text, placed_by_actor_type text, placed_by_actor_id text, deleted_at text);
    create table customer(id text); create table b2b_buyer(customer_id text, company_id text, active integer, deleted_at text);`);
  db.exec(`insert into customer values('A'),('foreignBuyer'); insert into b2b_buyer values('A','visible',0,null),('foreignBuyer','foreign',1,null);`);
  const insertOrder = db.prepare('insert into "order" values(?,?,0)');
  const insertContext = db.prepare('insert into b2b_order_context values(?,?,?,?,?,null)');
  const rows = [
    ["shared", "B", "visible", "B", "customer", "A"],
    ["contact", "A", "visible", "A", "user", "merchant"],
    ["historical", "B", "visible", "A", "system", "system"],
    ["unrelated", "B", "visible", "B", "customer", "C"],
    ["same_user_id", "B", "visible", "B", "user", "A"],
    ["foreign", "B", "foreign", "B", "customer", "A"],
    ["personal", "A", null, null, null, null],
  ];
  for (const [id, native, company, contact, actorType, actorId] of rows) {
    insertOrder.run(id, native);
    if (company) insertContext.run(id, company, contact, actorType, actorId);
  }
  const scope = {
    hasRegistration: (key: string) => tracking && [SALES_SCOPE_KEY, "sales_representative"].includes(key),
    resolve: (key: string) => {
      if (key === SALES_SCOPE_KEY) return { actor_id: "merchant", restricted, user_ids: ["representative"] };
      if (key === "sales_representative") return { portfolioQuery: { portfolioPredicate: (column: string) => ({sql: `${column} = ?`, bindings: ["visible"]}) } };
      if (key === "query") return { graph: async ({filters}: any) => {
        const predicate = compile(filters, "buyer_customer");
        return { data: db.prepare(`select buyer_customer.id from customer buyer_customer where ${predicate.sql}`).all(...predicate.params) };
      } };
      throw Error(`Unexpected dependency ${key}`);
    },
  } as any;
  return { db, scope };
}
async function request(scope: any, query: Record<string, unknown>) {
  const req: any = { scope, query, allowed: [], params: {}, method: "GET", auth_context: {actor_type: "user", actor_id: "merchant"} };
  for (const middleware of companyOrderListMiddlewares[0].middlewares)
    await new Promise<void>((resolve, reject) => Promise.resolve(middleware(req, {} as any, (error?: unknown) => error ? reject(error) : resolve())).catch(reject));
  return req;
}
function select(f: ReturnType<typeof fixture>, req: any) {
  const input = companyOrderListQuery(req, req.filterableFields.company_id);
  const predicate = compile(withSalesFilter(f.scope, input.variables.filters, "order"), "native_order");
  const count = (f.db.prepare(`select count(*) as count from "order" native_order where ${predicate.sql}`).get(...predicate.params) as {count: number}).count;
  const rows = f.db.prepare(`select native_order.id from "order" native_order where ${predicate.sql} order by native_order.id limit ? offset ?`).all(...predicate.params, input.variables.take, input.variables.skip);
  return { count, ids: rows.map(row => row.id) };
}
test("Buyer B contact and A finisher both participate; Company and Sales scope apply before count/page", async () => {
  const f = fixture(true);
  try {
    for (const [offset, expected] of [[0, ["contact"]], [1, ["historical"]], [2, ["shared"]], [3, []]] as const) {
      const req = await request(f.scope, {buyer_id: "A", limit: "1", offset: String(offset)});
      assert.deepEqual(select(f, req), {count: 3, ids: expected});
    }
    const req = await request(f.scope, {buyer_id: "A", company_id: "foreign", limit: "20"});
    assert.deepEqual(select(f, req), {count: 0, ids: []});
    assert.equal((f.db.prepare('select customer_id from "order" where id = ?').get("shared") as any).customer_id, "B");
  } finally { f.db.close(); }
});
test("native customer_id still means transaction contact, independent of participation", async () => {
  const f = fixture(true);
  try { assert.deepEqual(select(f, await request(f.scope, {customer_id: "A", limit: "20"})), {count: 1, ids: ["contact"]}); }
  finally { f.db.close(); }
});
test("Buyer filter values remain bound; merchant/system actors sharing A's id are excluded", async () => {
  const id = "A' or 1=1 --";
  const filters = buyerOrderListFilters({buyer_id: id, customer_id: "B", q: "search"});
  assert.equal(filters.q, "search");
  const predicate = compile(filters, "native_order");
  assert.ok(!predicate.sql.includes(id)); assert.deepEqual(predicate.params, ["B", id, id, id]);
  assert.match(predicate.sql, /placed_by_actor_type = 'customer'/);
});
test("Buyer access requires both native read policies and a scoped historical Buyer", async t => {
  t.mock.method(MedusaModule, "isInstalled", () => true);
  const f = fixture(true);
  const req: any = { scope: f.scope, filterableFields: {buyer_id: "A"}, auth_context: {actor_type: "user", actor_id: "merchant"} };
  try {
    for (const permissions of [["order:read"], ["customer:read"]]) {
      req.rbac_context = {role_ids:["role"], permissions};
      await assert.rejects(assertBuyerOrderAccess(req, {} as any), (error: any) => error.type === "forbidden");
    }
    req.rbac_context = {role_ids:["role"], permissions:["order:read", "customer:read"]};
    await assert.doesNotReject(assertBuyerOrderAccess(req, {} as any));
    for (const buyer of ["unknown", "foreignBuyer"]) {
      req.filterableFields.buyer_id = buyer;
      await assert.rejects(assertBuyerOrderAccess(req, {} as any), (error: any) => error.type === "not_found");
    }
    // An ordinary order-only list does not acquire a Customer-read requirement.
    req.filterableFields = {}; req.rbac_context.permissions = ["order:read"];
    await assert.doesNotReject(assertBuyerOrderAccess(req, {} as any));
  } finally { f.db.close(); }
});
test("async native export rejects Buyer selection instead of persisting an ORM fragment", async () => {
  await assert.rejects(exportOrders({query:{buyer_id:"A"}} as any, {} as any), /authenticated GET export/);
});

test("explicit Sales tracking does not turn a Buyer filter into a current Company ACL", async t => {
  t.mock.method(MedusaModule, "isInstalled", () => true);
  const f = fixture(false, true);
  const rbacContext = { role_ids: ["role"], permissions: ["order:read", "customer:read"] };
  const req = { scope: f.scope, filterableFields: { buyer_id: "foreignBuyer" }, auth_context: { actor_type: "user", actor_id: "merchant" }, rbac_context: rbacContext } as unknown as Parameters<typeof assertBuyerOrderAccess>[0];
  try {
    // Current assignment may change after the Order's immutable responsibility.
    // Native Customer/Order permissions still apply; a tracking choice grants nothing.
    await assert.doesNotReject(() => assertBuyerOrderAccess(req, {} as Parameters<typeof assertBuyerOrderAccess>[1]));
    const denied = { ...req, rbac_context: { role_ids: ["role"], permissions: ["order:read"] } } as unknown as Parameters<typeof assertBuyerOrderAccess>[0];
    await assert.rejects(() => assertBuyerOrderAccess(denied, {} as Parameters<typeof assertBuyerOrderAccess>[1]), (error: unknown) => Boolean(error && typeof error === "object" && "type" in error && error.type === "forbidden"));
  } finally { f.db.close(); }
});
