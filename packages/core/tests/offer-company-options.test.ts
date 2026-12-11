import assert from "node:assert/strict";
import { test } from "node:test";
import { RawQueryFragment } from "@medusajs/framework/mikro-orm/core";
import { MedusaModule } from "@medusajs/framework/modules-sdk";
import { offerCompanyOptions, offerCompanyOptionsQuery, offerCompanyOptionsMiddlewares, authorizeOfferCompanyExclusions } from "../src/lib/offer-company-options";
import { SALES_SCOPE_KEY } from "../src/sales-scope";

const response = () => ({ value: undefined as any, json(value: any) { this.value = value; return this; } });
const members: Record<string, string[]> = { G1: ["A", "B"], G2: ["B"], bulk: Array.from({ length: 125 }, (_, i) => `bulk${i}`) };
const rows = [...["A", "B", "C", "D"], ...members.bulk].map(id => ({ id, name: id.startsWith("bulk") ? `Wholesale ${id}` : `Company ${id}`, metadata: { private: true } }));
const fragment = (filters: any) => Object.keys(filters).map(key => RawQueryFragment.getKnownFragment(key, false)).find(Boolean);
function fixture(query: Record<string, unknown> = {}) {
  const calls: { filters: any; config: any }[] = [];
  let groupReads = 0;
  const svc = {
    listCompanyGroups: async (filters: any, config: any) => { groupReads++; assert.ok(config.take <= 100); return filters.id.map((id: string) => ({ id })); },
    // Test double for the database boundary; the asserted SQL below defines the
    // real predicate. Native SQL execution is covered by the integrated QA.
    listAndCountCompanies: async (filters: any, config: any) => {
      calls.push({ filters, config });
      const membership = fragment(filters);
      const covered = new Set((membership?.params as string[] ?? []).flatMap(id => members[id] ?? []));
      const excluded = new Set(filters.id?.$nin ?? []);
      const q = filters.name?.$ilike?.slice(1, -1).toLowerCase() ?? "";
      const eligible = rows.filter(row => !covered.has(row.id) && !excluded.has(row.id) && row.name.toLowerCase().includes(q));
      return [eligible.slice(config.skip, config.skip + config.take), eligible.length];
    },
  };
  const req = { query, scope: { resolve: () => svc } } as any;
  return { req, res: response(), calls, groupReads: () => groupReads };
}
test("selected groups are unioned before search/count/pagination, with bound membership IDs", async () => {
  const f = fixture({ q: "Company", limit: "1", offset: "0", exclude_company_group_ids: JSON.stringify(["G1", "G2"]), exclude_company_ids: JSON.stringify(["C"]) });
  await offerCompanyOptions(f.req, f.res as any);
  const predicate = fragment(f.calls[0].filters)!;
  assert.match(predicate.sql, /not exists\s*\(/i);
  assert.match(predicate.sql, /membership.company_id = .*\.id/);
  assert.match(predicate.sql, /membership.company_group_id in \(\?, \?\)/);
  assert.match(predicate.sql, /membership.deleted_at is null/);
  assert.match(predicate.sql, /member_group.deleted_at is null/);
  assert.deepEqual(predicate.params, ["G1", "G2"]);
  assert.equal(predicate.sql.includes("G1"), false);
  assert.deepEqual(f.calls[0].filters.id, { $nin: ["C"] });
  assert.deepEqual(f.calls[0].config, { take: 1, skip: 0, select: ["id", "name"], order: { name: "ASC", id: "ASC" } });
  assert.deepEqual(f.res.value.companies, [{ id: "D", name: "Company D" }]);
  assert.equal(f.res.value.count, 1);
  assert.equal(f.res.value.limit, 1); assert.equal(f.res.value.offset, 0);
});
test("removing one overlapping group restores A while B remains excluded until the final group is removed", async () => {
  for (const [groups, visible] of [[ ["G1", "G2"], ["D"] ], [ ["G2"], ["A", "D"] ], [ [], ["A", "B", "D"] ]] as [string[], string[]][]) {
    const f = fixture({ q: "Company ", limit: 100, exclude_company_group_ids: JSON.stringify(groups), exclude_company_ids: '["C"]' });
    await offerCompanyOptions(f.req, f.res as any);
    assert.deepEqual(f.res.value.companies.filter((row: any) => !row.id.startsWith("bulk")).map((row: any) => row.id), visible);
  }
});
test("a group with more than twenty members does not truncate coverage or leave empty first pages", async () => {
  const f = fixture({ limit: 2, offset: 2, exclude_company_group_ids: '["bulk"]' });
  await offerCompanyOptions(f.req, f.res as any);
  assert.deepEqual(f.res.value.companies, [{ id: "C", name: "Company C" }, { id: "D", name: "Company D" }]);
  assert.equal(f.res.value.count, 4);
  assert.equal(f.groupReads(), 1); assert.equal(f.calls.length, 1);
});
test("search cannot return a covered member and projections contain only Company id/name", async () => {
  const f = fixture({ q: "Company B", exclude_company_group_ids: '["G1"]' });
  await offerCompanyOptions(f.req, f.res as any);
  assert.equal(f.res.value.count, 0); assert.deepEqual(f.res.value.companies, []);
  const visible = fixture({ q: "Company A" });
  await offerCompanyOptions(visible.req, visible.res as any);
  assert.deepEqual(visible.res.value.companies, [{ id: "A", name: "Company A" }]);
});
test("lookup refuses malformed/unbounded filters before touching services", async () => {
  for (const query of [ { exclude_company_group_ids: "G1" }, { exclude_company_ids: '[null]' }, { exclude_company_ids: JSON.stringify(Array.from({ length: 101 }, (_, i) => String(i))) }, { exclude_company_group_ids: '[""]' }, { limit: 101 }, { limit: [1] }, { offset: -1 }, { q: {} }, { fields: "*" } ]) {
    const f = fixture(query);
    await assert.rejects(offerCompanyOptions(f.req, f.res as any), /Use a Company name/);
    assert.equal(f.calls.length, 0); assert.equal(f.groupReads(), 0);
  }
  assert.deepEqual(offerCompanyOptionsQuery({ query: { exclude_company_group_ids: '["G2","G1","G1"]' } } as any).exclude_company_group_ids, ["G1", "G2"]);
});
test("Company and group lookups preserve sales predicates; an inaccessible group is refused", async () => {
  const calls: any[] = [];
  let visibleGroups = true;
  const svc = { listCompanyGroups: async (filters: any) => { calls.push(filters); return visibleGroups ? [{ id: "G1" }] : []; }, listAndCountCompanies: async (filters: any) => { calls.push(filters); return [[], 0]; } };
  const selection = { actor_id: "merchant", restricted: true, user_ids: ["rep"] };
  const capability = { portfolioQuery: { portfolioPredicate: (column: string) => ({ sql: `${column} in (?)`, bindings: ["company-visible"] }), groupPredicate: (column: string) => ({ sql: `${column} in (?)`, bindings: ["group-visible"] }) } };
  const scope = { hasRegistration: (key: string) => [SALES_SCOPE_KEY, "sales_representative"].includes(key), resolve: (key: string) => key === SALES_SCOPE_KEY ? selection : key === "sales_representative" ? capability : svc };
  const req = { query: { exclude_company_group_ids: '["G1"]' }, scope } as any;
  await offerCompanyOptions(req, response() as any);
  assert.deepEqual(calls[0].$and[0], { id: ["G1"] });
  assert.ok(fragment(calls[0].$and[1])!.params.includes("group-visible"));
  assert.ok(fragment(calls[1].$and[1])!.params.includes("company-visible"));
  assert.ok(fragment(calls[1].$and[0]), "membership exclusion remains conjoined with the sales predicate");
  calls.length = 0; visibleGroups = false;
  await assert.rejects(offerCompanyOptions(req, response() as any), /Company group resource not found/);
  assert.equal(calls.length, 1, "no Company options may be read for an inaccessible group");
});
test("Company-read is always required; group-read is required only for membership exclusions", async t => {
  t.mock.method(MedusaModule, "isInstalled", () => true);
  const companyGuard = offerCompanyOptionsMiddlewares[0].middlewares[0];
  const req = (permissions: string[], groups = "[]") => ({ query: { exclude_company_group_ids: groups }, auth_context: { actor_type: "user", actor_id: "merchant" }, rbac_context: { role_ids: ["role"], permissions } } as any);
  await assert.rejects(async () => companyGuard(req([]), {} as any, () => undefined), /Insufficient permissions/);
  await companyGuard(req(["b2b_company:read"]), {} as any, () => undefined);
  let allowed = false;
  await authorizeOfferCompanyExclusions(req(["b2b_company:read"]), {} as any, () => { allowed = true; });
  assert.equal(allowed, true);
  await assert.rejects(async () => authorizeOfferCompanyExclusions(req(["b2b_company:read"], '["G1"]'), {} as any, () => undefined), /Insufficient permissions/);
  await authorizeOfferCompanyExclusions(req(["b2b_company:read", "b2b_company_group:read"], '["G1"]'), {} as any, () => undefined);
  const scoped = req(["*:*"]);
  scoped.rbac_context.scope = { type: "company", id: "foreign" };
  await assert.rejects(async () => companyGuard(scoped, {} as any, () => undefined), /unscoped RBAC context/);
});
