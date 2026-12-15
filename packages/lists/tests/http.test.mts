import { test } from "node:test";
import assert from "node:assert/strict";
import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import {
  GET as personalGet,
  POST as personalCreate,
} from "../src/api/store/lists/route";
import { GET as detailGet } from "../src/api/store/lists/[id]/route";
import { POST as copyPost } from "../src/api/store/lists/[id]/copy/route";
import { GET as companyGet } from "../src/api/store/b2b/companies/[company_id]/lists/route";
import { GET as templatesGet } from "../src/api/store/list-templates/route";
import { POST as storeListPost } from "../src/api/store/b2b/companies/[company_id]/lists/[id]/route";
import { POST as adminCreate } from "../src/api/admin/lists/route";
import { POST as adminListPost, DELETE as adminListDelete } from "../src/api/admin/lists/[id]/route";
import { POST as adminItemsPost } from "../src/api/admin/lists/[id]/items/route";
import { POST as adminItemPost, DELETE as adminItemDelete } from "../src/api/admin/lists/[id]/items/[item_id]/route";
import { GET as adminGet } from "../src/api/admin/lists/route";
import { GET as adminDetailGet } from "../src/api/admin/lists/[id]/route";
import { POST as settingsPost } from "../src/api/admin/lists/settings/route";

// Memory module port exercises the public HTTP behavior; not PostgreSQL or native cart workflow proof.
function fixture() {
  const settings = {
    id: "lists_settings",
    enabled: true,
    personal_enabled: true,
    company_enabled: true,
    templates_enabled: true,
  };
  const rows: Array<Record<string, unknown>> = [
    {
      id: "l1",
      title: "Mine",
      scope: "personal",
      customer_id: "cus1",
      company_id: null,
      published: false,
      items: [{ id: "i1", variant_id: "v1", quantity: 2 }],
    },
    {
      id: "l2",
      title: "Other Customer",
      scope: "personal",
      customer_id: "cus2",
      company_id: null,
      published: false,
      items: [],
    },
    {
      id: "lc1",
      title: "Company One",
      scope: "company",
      customer_id: null,
      company_id: "co1",
      published: false,
      items: [],
    },
    {
      id: "lc2",
      title: "Company Two",
      scope: "company",
      customer_id: null,
      company_id: "co2",
      published: false,
      items: [],
    },
    {
      id: "lt1",
      title: "Published",
      scope: "template",
      customer_id: null,
      company_id: null,
      published: true,
      items: [{ id: "it", variant_id: "v1", quantity: 3 }],
    },
    {
      id: "lt2",
      title: "Draft",
      scope: "template",
      customer_id: null,
      company_id: null,
      published: false,
      items: [],
    },
  ];
  const variants: Array<Record<string, unknown>> = [{ id: "v1", product_id: "prod_1", title: "Size M", sku: "SKU-M", product: { id: "prod_1", title: "Glove", thumbnail: "https://example.test/glove.png" } }];
  const variantQueries: Array<{ entity: string; filters: { id: string[] }; fields: string[] }> = [];
  const summaryQueries: string[][] = [];
  const listConfigs: Record<string, unknown>[] = [];
  let active = true;
  let writes = 0;
  const svc = {
    compositionSettings: settings, listListsSettings: async () => { throw Error("Legacy settings read"); },
    updateListsSettings: async (input: Record<string, unknown>) => {
      writes++;
      Object.assign(settings, input);
      return settings;
    },
    listAndCountSavedLists: async (
      filter: Record<string, unknown>,
      config: { skip: number; take: number; order?: Record<string, "ASC" | "DESC"> },
    ) => {
      listConfigs.push(structuredClone(config));
      const match = (row: Record<string, unknown>, filter: Record<string, unknown>): boolean => Object.entries(filter).every(([key, value]) => {
        if (value === undefined) return true;
        if (key === "$or") return (value as Record<string, unknown>[]).some(part => match(row, part));
        if (value && typeof value === "object" && "$ilike" in value) {
          const term = String(value.$ilike).slice(1, -1).replace(/\\(.)/g, "$1");
          return String(row[key]).toLowerCase().includes(term.toLowerCase());
        }
        return row[key] === value;
      });
      const hits = rows.filter(row => match(row, filter));
      for (const [key, direction] of Object.entries(config.order ?? {}).reverse()) hits.sort((a, b) => String(a[key] ?? "").localeCompare(String(b[key] ?? "")) * (direction === "DESC" ? -1 : 1));
      return [hits.slice(config.skip, config.skip + config.take), hits.length];
    },
    retrieveSavedList: async (id: string) => {
      const row = rows.find((r) => r.id === id);
      if (!row) throw new Error("not found");
      return row;
    },
    createSavedLists: async (input: Record<string, unknown>) => {
      writes++;
      const row = { id: "new_" + writes, ...structuredClone(input) };
      rows.push(row);
      return row;
    },
    updateSavedLists: async (input: Record<string, unknown>) => {
      writes++; const target = rows.find(row => row.id === input.id)!; Object.assign(target, input); return target;
    },
    softDeleteSavedLists: async (_id: string) => { writes++; },
    createSavedListItems: async (input: Record<string, unknown>) => { writes++; return { id: "new_item", ...input }; },
    updateSavedListItems: async (input: Record<string, unknown>) => { writes++; return input; },
    softDeleteSavedListItems: async (_id: string) => { writes++; },
    copySavedList: async(input:Record<string,unknown>,items:unknown[])=>{
      writes++;const row={id:"new_"+writes,...structuredClone(input),items:structuredClone(items)};rows.push(row);return row;
    },
  };
  const scope = {
    resolve(key: string) {
      if (key === "lists") return svc;
      if (key === "customer")
        return { retrieveCustomer: async (id: string) => ({ id }), listCustomers: async ({ id }: { id: string | string[] }) => (Array.isArray(id) ? id : [id]).map(value => ({ id: value, first_name: "Customer", last_name: value, email: `${value}@example.test` })) };
      if (key === "user")
        return {
          retrieveUser: async (id: string) => {
            if (id !== "user1") throw new Error("missing User");
            return { id };
          },
        };
      if (key === "b2b_core")
        return {
          retrieveCompany: async (id: string) => ({ id, status: "active" }),
          listCompanies: async ({ id }: { id: string | string[] }) => (Array.isArray(id) ? id : [id]).map(value => ({ id: value, name: `Company ${value}` })),
          listBuyers: async (filter: { company_id: string }) =>
            active && filter.company_id === "co1"
              ? [{ company_id: "co1", customer_id: "cus1", active: true }]
              : [],
        };
      if (key === "__pg_connection__") return { raw: async (_sql: string, ids: string[]) => {
        summaryQueries.push([...ids]);
        return { rows: ids.map(list_id => {
          const row = rows.find(row => row.id === list_id)!;
          const items = (row.items ?? []) as { variant_id: string; quantity: number }[];
          const products = items.map(item => variants.find(variant => variant.id === item.variant_id)?.product_id);
          return { list_id, reference_count: String(items.length), quantity_total: String(items.reduce((sum, item) => sum + item.quantity, 0)), product_count: products.every(product => typeof product === "string") ? String(new Set(products).size) : null };
        }) };
      } };
      if (key === "query") return { graph: async (query: { entity: string; filters: { id: string[] }; fields: string[] }) => {
        variantQueries.push(structuredClone(query));
        return { data: variants.filter(variant => query.filters.id.includes(String(variant.id))) };
      } };
      throw new Error(key);
    },
  };
  const req = {
    scope,
    auth_context: { actor_type: "customer", actor_id: "cus1" },
    params: {},
    query: { context: "personal" },
    body: {},
  } as unknown as AuthenticatedMedusaRequest;
  function response() {
    return {
      body: undefined as unknown,
      code: 200,
      headers: {} as Record<string, string>,
      status(code: number) {
        this.code = code;
        return this;
      },
      setHeader(k: string, v: string) {
        this.headers[k] = v;
      },
      json(body: unknown) {
        this.body = body;
        return this;
      },
    };
  }
  const invoke = async (
    handler: (
      req: AuthenticatedMedusaRequest,
      res: MedusaResponse,
    ) => Promise<unknown>,
  ) => {
    const res = response();
    await handler(req, res as unknown as MedusaResponse);
    return res;
  };
  return {
    req,
    settings,
    rows,
    variants,
    variantQueries,
    summaryQueries,
    listConfigs,
    invoke,
    writes: () => writes,
    deactivate: () => {
      active = false;
    },
  };
}
test("personal collection returns only Customer-owned lists before pagination", async () => {
  const f = fixture();
  f.req.query = { context: "personal", limit: "1", offset: "0" };
  const r = await f.invoke(personalGet);
  assert.deepEqual(
    (r.body as { lists: { id: string }[] }).lists.map((l) => l.id),
    ["l1"],
  );
  assert.equal((r.body as { count: number }).count, 1);
  assert.equal(r.headers["Cache-Control"], "private, no-store");
});
test("explicit personal context, real Customer and matching owner are required", async () => {
  const f = fixture();
  f.req.query = {};
  await assert.rejects(() => f.invoke(personalGet));
  f.req.query = { context: "personal" };
  f.req.params = { id: "l2" };
  await assert.rejects(() => f.invoke(detailGet));
  assert.equal(f.writes(), 0);
});
test("Company collection rechecks active Buyer and never crosses Companies", async () => {
  const f = fixture();
  f.req.query = {};
  f.req.params = { company_id: "co1" };
  const r = await f.invoke(companyGet);
  assert.deepEqual(
    (r.body as { lists: { id: string }[] }).lists.map((l) => l.id),
    ["lc1"],
  );
  f.req.params = { company_id: "co2" };
  await assert.rejects(() => f.invoke(companyGet));
  f.req.params = { company_id: "co1" };
  f.deactivate();
  await assert.rejects(() => f.invoke(companyGet));
});
test("template catalog contains only published templates and has independent usage toggle", async () => {
  const f = fixture();
  f.req.params={company_id:"co1"};
  f.settings.personal_enabled = false;
  const r = await f.invoke(templatesGet);
  assert.deepEqual(
    (r.body as { lists: { id: string }[] }).lists.map((l) => l.id),
    ["lt1"],
  );
  f.settings.templates_enabled = false;
  await assert.rejects(() => f.invoke(templatesGet));
});
test("a published merchant template copies independently into the explicit target", async () => {
  const f = fixture();
  f.req.params = { id: "lt1",company_id:"co1" };
  f.req.body = { title: "My copy" };
  const r = await f.invoke(copyPost);
  assert.equal(r.code, 201);
  const copy = (r.body as { list: Record<string, unknown> }).list;
  assert.equal(copy.scope, "company");
  assert.equal(copy.company_id, "co1");
  assert.equal(copy.published, false);
  assert.deepEqual(copy.items, [{ variant_id: "v1", quantity: 3 }]);
  (f.rows[4].items as { quantity: number }[])[0].quantity = 99;
  assert.equal((copy.items as { quantity: number }[])[0].quantity, 3);
});
test("configured personal-list restriction preserves data; spoofed ownership is rejected", async () => {
  const f = fixture();
  f.settings.personal_enabled = false;
  f.req.body = { title: "No" };
  await assert.rejects(() => f.invoke(personalCreate));
  f.settings.personal_enabled = true;
  f.req.body = { title: "No", customer_id: "cus2", unit_price: 0 };
  await assert.rejects(() => f.invoke(personalCreate));
  assert.equal(f.writes(), 0);
  assert.equal(f.rows.length, 6);
});
test("Admin handlers reject Customer identity even when called without middleware", async () => {
  const f = fixture();
  await assert.rejects(() => f.invoke(adminGet));
  f.req.body = { enabled: false };
  await assert.rejects(() => f.invoke(settingsPost));
  assert.equal(f.writes(), 0);
});
test("native merchant can inspect every list but cannot change composition", async () => {
  const f = fixture();
  f.req.auth_context = {
    ...f.req.auth_context,
    actor_type: "user",
    actor_id: "user1",
  };
  f.req.query = {};
  const r = await f.invoke(adminGet);
  assert.equal((r.body as { count: number }).count, 6);
  f.req.body = { enabled: false, company_enabled: false };
  await assert.rejects(() => f.invoke(settingsPost), /configuration_managed_in_code/);
  assert.equal(f.settings.enabled, true);
  assert.equal(f.settings.personal_enabled, true);
  assert.equal(f.settings.company_enabled, true);
  assert.equal(f.writes(), 0);
  f.req.auth_context = {
    ...f.req.auth_context,
    actor_type: "user",
    actor_id: "gone_user",
  };
  await assert.rejects(() => f.invoke(adminGet));
});

test("merchant table filters publication and searches before native pagination and stable title sorting", async () => {
  const f = fixture();
  f.req.auth_context = { ...f.req.auth_context, actor_type: "user", actor_id: "user1" };
  for (let index = 0; index < 25; index++) f.rows.push({ id: `bulk_${index}`, title: `Bulk ${String(index).padStart(2, "0")}`, scope: "template", customer_id: null, company_id: null, published: true, items: [] });
  f.req.query = { limit: "20", offset: "20", scope: "template", published: "true", order: "title" };
  let response = (await f.invoke(adminGet)).body as { lists: { title: string }[]; count: number };
  assert.equal(response.count, 26);
  assert.deepEqual(response.lists.map(list => list.title), ["Bulk 20", "Bulk 21", "Bulk 22", "Bulk 23", "Bulk 24", "Published"]);
  f.req.query = { q: "Bulk 0", scope: "template", published: "true" };
  response = (await f.invoke(adminGet)).body as typeof response;
  assert.equal(response.count, 10);
  f.req.query = { published: "false", scope: "template" };
  response = (await f.invoke(adminGet)).body as typeof response;
  assert.equal(response.count, 1);
  assert.equal(response.lists[0].title, "Draft");
  f.req.query = { q: "%" };
  response = (await f.invoke(adminGet)).body as typeof response;
  assert.equal(response.count, 0, "search treats SQL wildcard characters literally");
  f.req.query = { order: "customer.password_hash" };
  await assert.rejects(() => f.invoke(adminGet));
});
test("merchant list detail resolves current product variants without a stored price snapshot", async () => {
  const f = fixture();
  f.req.auth_context = { ...f.req.auth_context, actor_type: "user", actor_id: "user1" };
  f.req.params = { id: "l1" };
  const response = (await f.invoke(adminDetailGet)).body as { list: { items: { quantity: number; variant: { sku: string; product: { title: string } } }[] } };
  assert.equal(response.list.items[0].quantity, 2);
  assert.equal(response.list.items[0].variant.sku, "SKU-M");
  assert.equal(response.list.items[0].variant.product.title, "Glove");
  assert.equal("unit_price" in response.list.items[0], false);
});

test("personal wishlist cannot browse, read or copy published merchant product lists", async()=>{
 const f=fixture();await assert.rejects(()=>f.invoke(templatesGet));
 f.req.params={id:"lt1"};await assert.rejects(()=>f.invoke(detailGet));
 f.req.body={title:"Forbidden copy"};await assert.rejects(()=>f.invoke(copyPost));
});

test("merchant list DTO aggregates page-only products, references and units without loading items", async () => {
  const f = fixture();
  f.req.auth_context = { ...f.req.auth_context, actor_type: "user", actor_id: "user1" };
  f.variants.push({ id: "v2", product_id: "prod_1" }, { id: "v3", product_id: "prod_2" }, { id: "v_offpage", product_id: "prod_elsewhere" });
  f.rows.splice(0, f.rows.length,
    { id: "metrics", title: "AA Metrics", scope: "company", company_id: "co1", customer_id: null, published: false, items: [{ id: "one", variant_id: "v1", quantity: 2 }, { id: "two", variant_id: "v2", quantity: 4 }, { id: "three", variant_id: "v3", quantity: 6 }] },
    { id: "offpage", title: "ZZ Other", scope: "company", company_id: "co2", customer_id: null, published: false, items: [{ id: "four", variant_id: "v_offpage", quantity: 1 }] });
  f.req.query = { limit: "1", offset: "0", scope: "company", order: "title" };
  const response = (await f.invoke(adminGet)).body as { lists: { product_count: number | null; reference_count: number; quantity_total: number }[]; count: number };
  assert.equal(response.count, 2);
  assert.equal(response.lists.length, 1);
  assert.deepEqual({ products: response.lists[0].product_count, references: response.lists[0].reference_count, units: response.lists[0].quantity_total }, { products: 2, references: 3, units: 12 });
  assert.deepEqual(f.variantQueries, []);
  assert.deepEqual(f.summaryQueries, [["metrics"]]);
  assert.equal("relations" in f.listConfigs[0], false);
  assert.equal("items" in response.lists[0], false);
});
test("missing native variants expose an unknown product count rather than a false zero", async () => {
  const f = fixture();
  f.req.auth_context = { ...f.req.auth_context, actor_type: "user", actor_id: "user1" };
  f.rows.splice(0, f.rows.length,
    { id: "missing", title: "AA Missing", scope: "template", customer_id: null, company_id: null, published: true, items: [{ id: "one", variant_id: "v1", quantity: 2 }, { id: "deleted", variant_id: "v_missing", quantity: 1 }] },
    { id: "empty", title: "ZZ Empty", scope: "template", customer_id: null, company_id: null, published: false, items: [] });
  f.req.query = { order: "title" };
  const response = (await f.invoke(adminGet)).body as { lists: { product_count: number | null; reference_count: number; quantity_total: number }[] };
  assert.equal(response.lists[0].product_count, null);
  assert.equal(response.lists[0].reference_count, 2);
  assert.equal(response.lists[0].quantity_total, 3);
  assert.equal(response.lists[1].product_count, 0);
  assert.equal(f.variantQueries.length, 0);
  assert.deepEqual(f.summaryQueries, [["missing", "empty"]]);
});


test("merchant Admin cannot create or mutate company-owned wishlists", async () => {
  const operations = [
    [adminCreate, { title: "Merchant overwrite", scope: "company", company_id: "co1" }],
    [adminListPost, { title: "Merchant overwrite" }],
    [adminListDelete, {}],
    [adminItemsPost, { variant_id: "v2", quantity: 1 }],
    [adminItemPost, { quantity: 9 }],
    [adminItemDelete, {}],
  ] as const;
  for (const [handler, input] of operations) {
    const f = fixture();
    f.req.auth_context = { actor_type: "user", actor_id: "user1" };
    f.req.params = { id: "lc1", item_id: "company_item" };
    f.req.body = input;
    f.rows.find(row => row.id === "lc1")!.items = [{ id: "company_item", variant_id: "v1", quantity: 2 }];
    await assert.rejects(() => f.invoke(handler), (error: any) => error.type === "not_allowed");
    assert.equal(f.writes(), 0, "Refused company writes have no persistent effects");
  }
});

test("merchant Admin retains template CRUD and item writes", async () => {
  for (const [handler, input] of [
    [adminCreate, { title: "Starter pack", scope: "template" }],
    [adminListPost, { title: "Updated selection", published: false }],
    [adminListDelete, {}],
    [adminItemsPost, { variant_id: "v2", quantity: 1 }],
    [adminItemPost, { quantity: 4 }],
    [adminItemDelete, {}],
  ] as const) {
    const f = fixture();
    f.req.auth_context = { actor_type: "user", actor_id: "user1" };
    f.req.params = { id: "lt1", item_id: "it" };
    f.req.body = input;
    await f.invoke(handler);
    assert.equal(f.writes(), 1);
  }
});

test("authorized company customers retain Store wishlist edits", async () => {
  const f = fixture();
  f.req.query = { context: "company", company_id: "co1" };
  f.req.params = { id: "lc1", company_id: "co1" };
  f.req.body = { title: "Buyer selection" };
  const result = await f.invoke(storeListPost);
  assert.equal((result.body as any).list.title, "Buyer selection");
  assert.equal(f.writes(), 1);
});


test("merchant Admin cannot mutate personal customer lists either", async () => {
  for (const [handler, input] of [
    [adminCreate, { title: "Overwrite", scope: "personal", customer_id: "cus1" }],
    [adminListPost, { title: "Overwrite" }],
    [adminListDelete, {}],
    [adminItemsPost, { variant_id: "v2", quantity: 1 }],
    [adminItemPost, { quantity: 9 }],
    [adminItemDelete, {}],
  ] as const) {
    const f = fixture();
    f.req.auth_context = { actor_type: "user", actor_id: "user1" };
    f.req.params = { id: "l1", item_id: "i1" };
    f.req.body = input;
    await assert.rejects(() => f.invoke(handler), (error: any) => error.type === "not_allowed");
    assert.equal(f.writes(), 0);
  }
});
