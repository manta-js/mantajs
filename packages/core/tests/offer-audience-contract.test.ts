import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { RawQueryFragment } from "@medusajs/framework/mikro-orm/core";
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

/** Execute the actual bound Sales predicates; no JS target allowlist replaces
 * the filter produced by the public validation handler. */
function scopedTargets(calls: ReturnType<typeof fixture>["calls"]) {
  const db=new DatabaseSync(":memory:")
  db.exec(`create table b2b_company(id text);create table b2b_company_group(id text);
    create table b2b_company_group_membership(company_id text,company_group_id text,deleted_at text);
    insert into b2b_company values('company'),('outside-company');
    insert into b2b_company_group values('group'),('outside-group');
    insert into b2b_company_group_membership values('company','group',null),('outside-company','outside-group',null);`)
  const compile=(filters:Record<string,any>,alias:string):{sql:string;bindings:any[]}=>{
    const clauses:string[]=[],bindings:any[]=[]
    for(const[key,value] of Object.entries(filters)){
      if(key==="$and")for(const item of value){const part=compile(item,alias);clauses.push(`(${part.sql})`);bindings.push(...part.bindings)}
      else{
        const fragment=RawQueryFragment.getKnownFragment(key,false)
        if(fragment){clauses.push(fragment.sql.replaceAll("[::alias::]",alias));bindings.push(...fragment.params)}
        else{assert.equal(key,"id");const ids=Array.isArray(value)?value:[value];clauses.push(`${alias}.id in (${ids.map(()=>"?").join(",")})`);bindings.push(...ids)}
      }
    }
    return{sql:clauses.join(" and ")||"1=1",bindings}
  }
  const list=(collection:string,table:string)=>(filters:any,config:any)=>{
    calls.push({collection,filters,config})
    const part=compile(filters,"target")
    return Promise.resolve(db.prepare(`select target.id from ${table} target where ${part.sql}`).all(...part.bindings))
  }
  return{service:{listCompanies:list("company","b2b_company"),listCompanyGroups:list("group","b2b_company_group")},close:()=>db.close()}
}
for (const kind of ["price-lists", "promotions"] as const) test(`${kind} validation rejects targets outside the merchant Sales scope`, async () => {
  for (const outside of ["company", "group"]) {
    const f = fixture("POST", {company_ids: outside === "company" ? ["outside-company"] : [],company_group_ids:outside === "group" ? ["outside-group"] : []})
    const resolve = f.req.scope.resolve, targets=scopedTargets(f.calls)
    f.req.scope.resolve = (key: string) => key === "b2b_core" ? targets.service : resolve(key)
    try{
      await assert.rejects((kind === "price-lists" ? validatePriceListAudience : validatePromotionAudience)(f.req,f.res), /Choose existing companies/)
      assert.equal(f.calls.length,1);assert.deepEqual(f.calls[0].config.select,["id"])
      f.req.body={company_ids:["company"],company_group_ids:["group"]}
      await (kind === "price-lists" ? validatePriceListAudience : validatePromotionAudience)(f.req,f.res)
      assert.deepEqual(f.result(),{company_ids:["company"],company_group_ids:["group"]})
    }finally{targets.close()}
  }
})
test("offer creation uses the same scoped target validation", async () => {
  const f = fixture("POST", {additional_data:{b2b_audience:{company_ids:["outside-company"],company_group_ids:[]}}})
  const resolve = f.req.scope.resolve,targets=scopedTargets(f.calls)
  f.req.scope.resolve = (key:string) => key === "b2b_core" ? targets.service : resolve(key)
  try{await assert.rejects(getCreateCompanyRules(f.req),/Choose existing companies/)}finally{targets.close()}
})

for (const kind of ["price-lists", "promotions"] as const) test(`${kind} union audience reads original target IDs and scoped display names`, async () => {
  const f = fixture();
  const resolve = f.req.scope.resolve;
  f.req.scope.resolve = (key: string) => {
    if (key === "pricing") return { retrievePriceList: async () => ({ price_list_rules: [
      { attribute: "company_audience", value: ["company:company", "group:group", "company:deleted"] },
      { attribute: "commerce_type", value: ["b2b"] },
    ] }) };
    if (key === "query") return { graph: async () => ({ data: [{ id: "offer", rules: [
      { id: "union", attribute: "company_audience", operator: "in", values: ["company:company", "group:group", "company:deleted"].map(value => ({ value })) },
      { id: "commerce", attribute: "commerce_type", values: [{ value: "b2b" }] },
    ] }] }) };
    return resolve(key);
  };
  await (kind === "price-lists" ? priceListAudience : promotionAudience)(f.req, f.res);
  assert.deepEqual(f.result().company_ids, ["company", "deleted"]);
  assert.deepEqual(f.result().company_group_ids, ["group"]);
  assert.deepEqual(f.result().companies, [{ id: "company", name: "Target Company" }]);
  assert.deepEqual(f.result().company_groups, [{ id: "group", name: "Target Group" }]);
  assert.equal(f.calls.length, 2);
});
