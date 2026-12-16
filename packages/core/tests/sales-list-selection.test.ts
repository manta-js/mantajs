import { strict as assert } from "node:assert";
import { test } from "node:test";
import { asValue } from "@medusajs/framework/awilix";
import { createMedusaContainer } from "@medusajs/framework/utils";
import type { MedusaRequest, MedusaResponse, MedusaNextFunction } from "@medusajs/framework/http";
import middleware from "../src/api/middlewares";
import { currentSalesScope, hasSalesSelection, salesResourceSql, withSalesFilter } from "../src/sales-scope";
import type { SalesSql } from "../src/sales-scope";

// Stand in for the optional sales provider. Core owns dispatch and binding order.
function predicateFor(resource: string) {
  return (column: string, ids: string[] = []): SalesSql => ({
    sql: `${resource}(${column}${ids.map(() => ", ?").join("")})`,
    bindings: [...ids],
  });
}
const portfolioQuery = {
  portfolioPredicate: predicateFor("company_selected"),
  anyRepresentativePredicate: predicateFor("company_assigned"),
  orderPredicate: predicateFor("order_selected"),
  anyOrderRepresentativePredicate: predicateFor("order_assigned"),
  groupPredicate: predicateFor("group_selected"),
};

function fixture(installed = true) {
  const parent = createMedusaContainer();
  const calls: string[] = [];
  parent.register("user", asValue({ retrieveUser: async (id: string) => {
    calls.push(id);
    if (id === "missing") throw Error("User not found");
    return { id, deleted_at: id === "deleted" ? new Date() : null };
  } }));
  if (installed) parent.register("sales_representative", asValue({
    getProfile: async () => { throw Error("Tracking must not require a separate profile"); },
    portfolioQuery,
  }));
  function request(path: string, query: Record<string, unknown>, actor = "user_a", actorType = "user") {
    return { path, method: "GET", query, scope: parent.createScope(), auth_context: { actor_id: actor, actor_type: actorType } } as unknown as MedusaRequest;
  }
  return { parent, request, calls };
}

/** Exercise public Core middleware registration, not a manually installed scope. */
async function runCollectionMiddleware(req: MedusaRequest) {
  for (const route of middleware.routes ?? []) {
    if (!(route.matcher instanceof RegExp) || !route.matcher.test(req.path)) continue;
    const normalized = route as { methods?: string[]; method?: string | string[] };
    const methods = normalized.methods ?? (Array.isArray(normalized.method) ? normalized.method : [normalized.method]);
    if (methods.filter(Boolean).length && !methods.includes("GET")) continue;
    for (const handler of route.middlewares ?? []) await new Promise<void>((resolve, reject) => {
      const next = ((error?: unknown) => error ? reject(error) : resolve()) as MedusaNextFunction;
      try { Promise.resolve(handler(req, {} as MedusaResponse, next)).catch(reject); } catch (error) { reject(error); }
    });
  }
}

for (const [path,kind] of [["/admin/b2b/companies","company"],["/admin/b2b/orders","order"],["/admin/b2b/orders/export","order"]] as const) {
  test(`public ${path} installs explicit mine before count/page without a profile`, async () => {
    const f = fixture(); const req = f.request(path, { portfolio: "mine", limit: "20", offset: "20", q: "Northstar" });
    const before = structuredClone(req.query);
    await runCollectionMiddleware(req);
    assert.deepEqual(currentSalesScope(req.scope), { actor_id: "user_a", restricted: false, user_ids: ["user_a"] });
    const descriptor = salesResourceSql(req.scope, kind, "resource")!;
    assert.deepEqual(descriptor.bindings, ["user_a"]);
    assert.match(descriptor.sql, kind === "order" ? /order_selected\(resource\.id, \?\)/ : /company_selected\(resource\.id, \?\)/);
    const filtered = withSalesFilter(req.scope, { q: "Northstar", status: "active" }, kind);
    assert.equal(filtered.q, "Northstar"); assert.ok(Array.isArray(filtered.$and));
    assert.deepEqual(req.query, before, "Native search/pagination input stays intact");
    assert.deepEqual(f.calls, ["user_a"]);
    assert.equal(currentSalesScope(f.parent), undefined);
  });
  test(`public ${path} selected native user and unassigned use the existing SQL port`, async () => {
    const f = fixture(); const selected = f.request(path, { sales_representative_id: "user_b" });
    await runCollectionMiddleware(selected);
    assert.deepEqual(currentSalesScope(selected.scope)?.user_ids, ["user_b"]);
    assert.deepEqual(salesResourceSql(selected.scope, kind, "resource")?.bindings, ["user_b"]);
    const unassigned = f.request(path, { unassigned: "true" }); await runCollectionMiddleware(unassigned);
    assert.equal(currentSalesScope(unassigned.scope)?.unassigned, true);
    assert.match(salesResourceSql(unassigned.scope, kind, "resource")!.sql, /not \(/);
  });
}

test("default/all preserve native visibility; request selection never leaks to the parent or siblings", async () => {
  const f = fixture();
  const a = f.request("/admin/b2b/orders", { portfolio: "mine" }, "user_a");
  const b = f.request("/admin/b2b/companies", { portfolio: "mine" }, "user_b");
  await Promise.all([runCollectionMiddleware(a), runCollectionMiddleware(b)]);
  assert.deepEqual(currentSalesScope(a.scope)?.user_ids, ["user_a"]);
  assert.deepEqual(currentSalesScope(b.scope)?.user_ids, ["user_b"]);
  for (const query of [{}, { portfolio: "all" }]) {
    const req = f.request("/admin/b2b/orders", query); await runCollectionMiddleware(req);
    assert.equal(hasSalesSelection(req.scope), false);
    assert.deepEqual(withSalesFilter(req.scope, { q: "native", status: "pending" }, "order"), { q: "native", status: "pending" });
  }
  assert.equal(currentSalesScope(f.parent), undefined);
});

test("explicit tracking rejects invalid native actors instead of returning an unfiltered list", async () => {
  for (const [actor,type] of [["missing","user"],["deleted","user"],["customer_a","customer"],["","user"]]) {
    const f = fixture(); const req = f.request("/admin/b2b/orders", { portfolio: "mine" }, actor, type);
    await assert.rejects(() => runCollectionMiddleware(req), /Admin|merchant|User|user/i);
    assert.equal(hasSalesSelection(req.scope), false);
  }
});

test("malformed or competing tracking filters fail before a SQL selection is installed", async () => {
  for (const query of [{ portfolio: ["mine"] }, { portfolio: "other" }, { sales_representative_id: { id: "user_a" } }, { sales_representative_id: "x' OR 1=1" }, { unassigned: "yes" }, { portfolio: "mine", sales_representative_id: "user_b" }, { unassigned: "true", sales_representative_id: "user_b" }]) {
    const f = fixture(); const req = f.request("/admin/b2b/companies", query);
    await assert.rejects(() => runCollectionMiddleware(req), /tracking|filter|selection|portfolio|representative/i);
    assert.equal(hasSalesSelection(req.scope), false);
  }
});

test("missing optional capability cannot pretend that mine succeeded", async () => {
  const f = fixture(false); const mine = f.request("/admin/b2b/orders", { portfolio: "mine" });
  await assert.rejects(() => runCollectionMiddleware(mine), /Sales|sales|tracking|installed|available/);
  for (const query of [{}, { portfolio: "all" }]) {
    const req = f.request("/admin/b2b/companies", query); await runCollectionMiddleware(req);
    assert.equal(hasSalesSelection(req.scope), false);
  }
});
