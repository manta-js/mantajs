import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { authorizeCompanyCatalog } from "../src/lib/company-catalog";
import { companySearchMiddlewares, searchCompanyProducts } from "../src/lib/company-search";
import { GET } from "../src/api/store/b2b/companies/[company_id]/search/route";

function fixture() {
  const calls: any[] = [];
  const company = { id: "co_A", status: "active", currency_code: "eur" };
  let buyers = [{ company_id: "co_A", customer_id: "alice", active: true, role: "member" }];
  const index = { entity: "product", fields: { status: { filterable: true }, sales_channel_ids: { filterable: true } } };
  const search = { getIndex: () => index, listRetrievableFields: () => ["id"] };
  const query = { search: async (input: any) => {
    calls.push(input);
    return { search_result: { hits: [{ id: "prod_ranked_first", document: { price_eur: 1, title: "private" } }, { id: "prod_second", document: {} }], metadata: { count: 8 } } };
  } };
  const req = {
    params: { company_id: "co_A" }, query: { region_id: "reg_eur", q: "SKU-42", offset: "2", limit: "2" } as any,
    auth_context: { actor_id: "alice" }, publishable_key_context: { sales_channel_ids: ["sc_A"] },
    scope: { resolve: (name: string) => {
      if (name === "b2b_core") return { retrieveCompany: async (id: string) => ({ ...company, id }), listBuyers: async () => buyers };
      if (name === "customer") return { retrieveCustomer: async () => ({ id: "alice" }) };
      if (name === "region") return { retrieveRegion: async (id: string) => ({ currency_code: id === "reg_usd" ? "usd" : "eur" }) };
      if (name === "search") return search;
      if (name === "query") return query;
      throw Error(name);
    } },
  } as any;
  let result: any;
  const res = { setHeader() {}, json(value: any) { result = value; } } as any;
  return { req, res, calls, index, search, company, revoke: () => { buyers = []; }, result: () => result };
}

test("Company search is authenticated and uses the existing catalogue boundary", () => {
  assert.equal(GET, searchCompanyProducts);
  assert.equal(companySearchMiddlewares[0].matcher, "/store/b2b/companies/:company_id/search");
  assert.equal(companySearchMiddlewares[0].method, "GET");
  assert.equal(companySearchMiddlewares[0].middlewares?.[1], authorizeCompanyCatalog);
  assert.equal(companySearchMiddlewares[0].middlewares?.length, 2);
});

test("Company search preserves engine ranking, forces published/channel scope and returns IDs without indexed prices", async () => {
  const f = fixture();
  f.req.query.filters = { status: "draft", sales_channel_ids: ["sc_foreign"] };
  f.req.query.fields = "*";
  await authorizeCompanyCatalog(f.req, f.res, () => {});
  await searchCompanyProducts(f.req, f.res);
  assert.deepEqual(f.calls, [{ entity: "product", fields: ["id"], filters: { q: "SKU-42", status: "published", sales_channel_ids: ["sc_A"] }, pagination: { skip: 2, take: 2 }, search_options: { count: "estimated" } }]);
  assert.deepEqual(f.result(), { ids: ["prod_ranked_first", "prod_second"], count: 8, offset: 2, limit: 2 });
});

test("search rejects missing trusted context, revoked Buyers, inactive Companies and foreign channel/region", async () => {
  const absent = fixture();
  await assert.rejects(searchCompanyProducts(absent.req, absent.res), /catalog context/);
  for (const mutate of [
    (f: ReturnType<typeof fixture>) => f.revoke(),
    (f: ReturnType<typeof fixture>) => { f.req.params.company_id = "co_foreign"; },
    (f: ReturnType<typeof fixture>) => { f.company.status = "inactive"; },
    (f: ReturnType<typeof fixture>) => { f.req.query.sales_channel_id = "sc_foreign"; },
    (f: ReturnType<typeof fixture>) => { delete f.req.query.region_id; },
    (f: ReturnType<typeof fixture>) => { f.req.query.region_id = "reg_usd"; },
    (f: ReturnType<typeof fixture>) => { f.req.publishable_key_context.sales_channel_ids = ["sc_A", "sc_B"]; },
    (f: ReturnType<typeof fixture>) => { f.req.auth_context.actor_id = "mallory"; },
  ]) {
    const f = fixture(); mutate(f);
    await assert.rejects(authorizeCompanyCatalog(f.req, f.res, () => {}));
    assert.equal(f.calls.length, 0);
  }
});

test("search fails closed when the product index cannot enforce scope or return indexed IDs", async () => {
  for (const mutate of [
    (f: ReturnType<typeof fixture>) => { f.index.fields.status.filterable = false; },
    (f: ReturnType<typeof fixture>) => { f.index.fields.sales_channel_ids.filterable = false; },
    (f: ReturnType<typeof fixture>) => { f.index.entity = "customer"; },
    (f: ReturnType<typeof fixture>) => { f.search.listRetrievableFields = () => []; },
  ]) {
    const f = fixture(); mutate(f);
    await authorizeCompanyCatalog(f.req, f.res, () => {});
    await assert.rejects(searchCompanyProducts(f.req, f.res), /scoped product search/);
    assert.equal(f.calls.length, 0);
  }
});

test("search validates text and bounded numeric pagination", async () => {
  for (const [key, value] of [["q", ["a", "b"]], ["q", "x".repeat(513)], ["offset", "-1"], ["offset", "1.5"], ["limit", "101"], ["limit", "0"]]) {
    const f = fixture(); f.req.query[key as string] = value;
    await authorizeCompanyCatalog(f.req, f.res, () => {});
    await assert.rejects(searchCompanyProducts(f.req, f.res), /Invalid search/);
    assert.equal(f.calls.length, 0);
  }
});
