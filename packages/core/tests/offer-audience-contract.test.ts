import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { priceListAudience, promotionAudience, validatePriceListAudience, validatePromotionAudience, getCreateCompanyRules } from "../src/lib/audiences";
import { SALES_SCOPE_KEY } from "../src/sales-scope";

function fixture(method = "GET", body: object = {}) {
  const calls: { collection: string; filters: any; config: any }[] = [];
  const service = {
    listCompanies: async (filters: any, config: any) => { calls.push({ collection: "company", filters, config }); return [{ id: "company", name: "Target Company", email: "secret@example.test" }]; },
    listCompanyGroups: async (filters: any, config: any) => { calls.push({ collection: "group", filters, config }); return [{ id: "group", name: "Target Group", metadata: { secret: true } }]; },
  };
  const selection = { actor_id: "merchant", restricted: true, user_ids: ["rep"] };
  const capability = { portfolioQuery: { portfolioPredicate: (column: string) => ({ sql: `${column} in (?)`, bindings: ["company"] }), groupPredicate: (column: string) => ({ sql: `${column} in (?)`, bindings: ["group"] }) } };
  const req = { method, params: { id: "offer" }, body, scope: {
    hasRegistration: (key: string) => [SALES_SCOPE_KEY, "sales_representative"].includes(key),
    resolve: (key: string) => {
      if (key === SALES_SCOPE_KEY) return selection;
      if (key === "sales_representative") return capability;
      if (key === "b2b_core") return service;
      if (key === "pricing") return { retrievePriceList: async () => ({ price_list_rules: [{ attribute: "company_id", value: ["company", "deleted"] }, { attribute: "company_group_ids", value: ["group"] }, { attribute: "commerce_type", value: ["b2b"] }] }) };
      if (key === "query") return { graph: async ({ entity }: any) => ({ data: entity === "promotion" ? [{ id: "offer", rules: [{ id: "rc", attribute: "company_id", values: [{ value: "company" }, { value: "deleted" }] }, { id: "rg", attribute: "company_group_ids", values: [{ value: "group" }] }, { id: "rt", attribute: "commerce_type", values: [{ value: "b2b" }] }] }] : [] }) };
      throw new Error(`Unexpected mutation/service: ${key}`);
    },
  } } as any;
  let result: any;
  const res = { json: (value: any) => { result = value; return value; } } as any;
  return { req, res, calls, result: () => result };
}
for (const kind of ["price-lists", "promotions"] as const) {
  test(`${kind} audience DTO uses two scoped bounded reads and exposes only assigned id/name`, async () => {
    const f = fixture();
    await (kind === "price-lists" ? priceListAudience : promotionAudience)(f.req, f.res);
    assert.deepEqual(f.result().companies, [{ id: "company", name: "Target Company" }]);
    assert.deepEqual(f.result().company_groups, [{ id: "group", name: "Target Group" }]);
    assert.deepEqual(f.result().company_ids, ["company", "deleted"]);
    assert.equal(f.calls.length, 2);
    for (const call of f.calls) {
      assert.deepEqual(call.config.select, ["id", "name"]);
      assert.ok(call.config.take <= 100);
      assert.equal(call.filters.$and.length, 2);
    }
    assert.ok(!JSON.stringify(f.result()).includes("secret"));
  });
  test(`${kind} preflight rejects 101 IDs before target/native writes`, async () => {
    const f = fixture("POST", { company_ids: Array.from({ length: 101 }, (_, i) => `company${i}`), company_group_ids: [] });
    await assert.rejects((kind === "price-lists" ? validatePriceListAudience : validatePromotionAudience)(f.req, f.res));
    assert.equal(f.calls.length, 0);
  });
  test(`${kind} valid audience preflight has no native mutation`, async () => {
    const f = fixture("POST", { company_ids: ["company"], company_group_ids: ["group"], commerce_types: ["b2b"] });
    await (kind === "price-lists" ? validatePriceListAudience : validatePromotionAudience)(f.req, f.res);
    assert.deepEqual(f.result(), { company_ids: ["company"], company_group_ids: ["group"], commerce_types: ["b2b"] });
    assert.equal(f.calls.length, 2);
  });
}
test("promotion preflight enforces the real campaign context before writes", async () => {
  const f = fixture("POST", { company_ids: [], company_group_ids: [], commerce_types: ["b2c", "b2b"] });
  const resolve = f.req.scope.resolve;
  f.req.scope.resolve = (key: string) => key === "query" ? { graph: async ({ entity }: any) => ({ data: entity === "promotion" ? [{ id: "offer", campaign_id: "business-campaign", rules: [{ attribute: "commerce_type", values: [{ value: "b2b" }] }] }] : [] }) } : resolve(key);
  await assert.rejects(validatePromotionAudience(f.req, f.res), /Campaign not found in this purchase context/);
});
test("legacy oversized audience keeps all assigned IDs while name lookups stay capped at 100", async () => {
  const f = fixture();
  const resolve = f.req.scope.resolve;
  const ids = Array.from({ length: 125 }, (_, i) => `company${i}`);
  f.req.scope.resolve = (key: string) => key === "pricing" ? { retrievePriceList: async () => ({ price_list_rules: [{ attribute: "company_id", value: ids }] }) } : resolve(key);
  await priceListAudience(f.req, f.res);
  assert.deepEqual(f.result().company_ids, ids);
  assert.deepEqual(f.result().companies, [], "a service cannot expand the DTO beyond assigned targets");
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].config.take, 100);
  assert.equal(f.calls[0].filters.$and[0].id.length, 100);
});
test("preflight rejects deleted targets through the same existence validation as mutation", async () => {
  const f = fixture("POST", { company_ids: ["gone"], company_group_ids: [] });
  const resolve = f.req.scope.resolve;
  f.req.scope.resolve = (key: string) => key === "b2b_core" ? { listCompanies: async () => [] } : resolve(key);
  await assert.rejects(validatePriceListAudience(f.req, f.res), /Choose existing companies/);
});

for (const kind of ["price-lists", "promotions"] as const) test(`${kind} validation rejects targets outside the merchant Sales scope`, async () => {
  for (const outside of ["company", "group"]) {
    const f = fixture("POST", {company_ids: outside === "company" ? ["outside-company"] : [],company_group_ids:outside === "group" ? ["outside-group"] : []})
    const resolve = f.req.scope.resolve
    f.req.scope.resolve = (key: string) => key === "b2b_core" ? {
      listCompanies: async (filters: any, config: any) => { f.calls.push({collection:"company",filters,config}); return filters.$and ? [] : [{id:"outside-company"}] },
      listCompanyGroups: async (filters: any, config: any) => { f.calls.push({collection:"group",filters,config}); return filters.$and ? [] : [{id:"outside-group"}] },
    } : resolve(key)
    await assert.rejects((kind === "price-lists" ? validatePriceListAudience : validatePromotionAudience)(f.req,f.res), /Choose existing companies/)
    assert.equal(f.calls.length,1)
    assert.equal(f.calls[0].filters.$and.length,2)
    assert.deepEqual(f.calls[0].config.select,["id"])
  }
})
test("offer creation uses the same scoped target validation", async () => {
  const f = fixture("POST", {additional_data:{b2b_audience:{company_ids:["outside-company"],company_group_ids:[]}}})
  const resolve = f.req.scope.resolve
  f.req.scope.resolve = (key:string) => key === "b2b_core" ? {listCompanies:async(filters:any)=>filters.$and ? [] : [{id:"outside-company"}]} : resolve(key)
  await assert.rejects(getCreateCompanyRules(f.req),/Choose existing companies/)
})
