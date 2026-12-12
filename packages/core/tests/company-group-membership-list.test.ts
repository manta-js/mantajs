import assert from "node:assert/strict";
import { test } from "node:test";
import { RawQueryFragment } from "@medusajs/framework/mikro-orm/core";
import { listGroups } from "../src/api/admin/b2b/company-groups/handlers";
import { SALES_SCOPE_KEY } from "../src/sales-scope";

const response = () => ({ value: undefined as any, json(value: any) { this.value = value; return this; } });
test("Company membership narrows the SQL list and count before paging while retaining search and ordering", async () => {
  let filters: any, config: any;
  const svc = { listAndCountCompanyGroups: async (f: any, c: any) => { filters = f; config = c; return [[{ id: "wholesale", name: "Wholesale" }], 27]; } };
  const res = response();
  const companyId = "company'bound";
  await listGroups({ query: { company_id: companyId, q: " wholesale ", limit: "5", offset: "10", order: "name" }, scope: { resolve: () => svc } } as any, res as any);
  assert.deepEqual(filters.name, { $ilike: "%wholesale%" });
  const membership = Object.keys(filters).map(key => RawQueryFragment.getKnownFragment(key, false)).find(Boolean);
  assert.ok(membership, "membership must be a database predicate, not an after-page array filter");
  assert.match(membership.sql, /exists\s*\(/i);
  assert.match(membership.sql, /b2b_company_group_membership/);
  assert.match(membership.sql, /membership.company_group_id = .*\.id/);
  assert.match(membership.sql, /membership.company_id = \?/);
  assert.match(membership.sql, /membership.deleted_at is null/);
  assert.equal(membership.sql.includes(companyId), false);
  assert.deepEqual(membership.params, [companyId]);
  assert.deepEqual(config, { skip: 10, take: 5, order: { name: "ASC", id: "ASC" } });
  assert.equal(res.value.count, 27); assert.equal(res.value.limit, 5); assert.equal(res.value.offset, 10);
});

test("membership selector refuses malformed or multiple Company IDs before listing", async () => {
  for (const company_id of ["", " ", [], ["A"], {}, null, "x".repeat(256)]) {
    let called = false;
    const svc = { listAndCountCompanyGroups: async () => { called = true; return [[], 0]; } };
    await assert.rejects(listGroups({ query: { company_id }, scope: { resolve: () => svc } } as any, response() as any));
    assert.equal(called, false);
  }
});

test("an inaccessible selected Company cannot reveal its membership through a shared visible Group", async () => {
  let listed = false;
  const svc = { listCompanies: async () => [], listAndCountCompanyGroups: async () => { listed = true; return [[], 0]; } };
  const selection = { actor_id: "merchant", restricted: true, user_ids: [] };
  const scope = { hasRegistration: (key: string) => key === SALES_SCOPE_KEY || key === "sales_representative", resolve: (key: string) => key === SALES_SCOPE_KEY ? selection : key === "sales_representative" ? {} : svc };
  await assert.rejects(listGroups({ query: { company_id: "foreign" }, scope } as any, response() as any), /Company resource not found/);
  assert.equal(listed, false);
});

test("selected Company membership remains conjoined with the sales portfolio group scope", async () => {
  let filters: any;
  const svc = { listCompanies: async () => [{ id: "visible" }], listAndCountCompanyGroups: async (value: any) => { filters = value; return [[], 0]; } };
  const selection = { actor_id: "merchant", restricted: true, user_ids: ["representative"] };
  const capability = { portfolioQuery: { portfolioPredicate: (column: string) => ({ sql: `${column} in (?)`, bindings: ["visible"] }), groupPredicate: (column: string) => ({ sql: `${column} in (?)`, bindings: ["assigned-group"] }) } };
  const scope = { hasRegistration: (key: string) => key === SALES_SCOPE_KEY || key === "sales_representative", resolve: (key: string) => key === SALES_SCOPE_KEY ? selection : key === "sales_representative" ? capability : svc };
  await listGroups({ query: { company_id: "visible", q: "trade" }, scope } as any, response() as any);
  assert.equal(filters.$and.length, 2);
  assert.deepEqual(filters.$and[0].name, { $ilike: "%trade%" });
  const fragments = filters.$and.map((part: any) => Object.keys(part).map(key => RawQueryFragment.getKnownFragment(key, false)).find(Boolean));
  assert.deepEqual(fragments[0].params, ["visible"]);
  assert.ok(fragments[1].params.includes("assigned-group"));
});


test("Group date ranges filter before membership pagination and retain count/order", async () => {
  let filters: any, config: any;
  const svc = { listAndCountCompanyGroups: async (f: any, c: any) => { filters=f;config=c;return [[],23]; } };
  const created_at={$gte:"2026-12-01T00:00:00.000Z",$lte:"2026-12-11T23:59:59.000Z"};
  const updated_at={$gte:"2026-12-10T00:00:00.000Z"};
  const res=response();
  await listGroups({query:{created_at,updated_at,limit:"20",offset:"20",order:"-updated_at",q:"Trade"},scope:{resolve:()=>svc}} as any,res as any);
  assert.deepEqual(filters.created_at,created_at);assert.deepEqual(filters.updated_at,updated_at);assert.deepEqual(filters.name,{$ilike:"%Trade%"});
  assert.deepEqual(config,{take:20,skip:20,order:{updated_at:"DESC",id:"ASC"}});assert.equal(res.value.count,23);
});
test("Group dates reject invalid ISO values, unknown comparisons and reversed ranges before listing",async()=>{
  for(const created_at of ["2026-12-01",{$gte:"bad"},{$raw:"sql"},{$gte:"2026-12-11T00:00:00Z",$lte:"2026-12-01T00:00:00Z"}]){
    let called=false;
    await assert.rejects(listGroups({query:{created_at},scope:{resolve:()=>({listAndCountCompanyGroups:async()=>{called=true;return [[],0];}})}} as any,response() as any));
    assert.equal(called,false);
  }
});
