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
import { GET as adminGet } from "../src/api/admin/lists/route";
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
  let active = true;
  let writes = 0;
  const svc = {
    listListsSettings: async () => [settings],
    updateListsSettings: async (input: Record<string, unknown>) => {
      writes++;
      Object.assign(settings, input);
      return settings;
    },
    listAndCountSavedLists: async (
      filter: Record<string, unknown>,
      config: { skip: number; take: number },
    ) => {
      const hits = rows.filter((r) =>
        Object.entries(filter).every(([k, v]) => v === undefined || r[k] === v),
      );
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
    copySavedList: async(input:Record<string,unknown>,items:unknown[])=>{
      writes++;const row={id:"new_"+writes,...structuredClone(input),items:structuredClone(items)};rows.push(row);return row;
    },
  };
  const scope = {
    resolve(key: string) {
      if (key === "lists") return svc;
      if (key === "customer")
        return { retrieveCustomer: async (id: string) => ({ id }) };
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
          listBuyers: async (filter: { company_id: string }) =>
            active && filter.company_id === "co1"
              ? [{ company_id: "co1", customer_id: "cus1", active: true }]
              : [],
        };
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
  f.req.params = { id: "lt1" };
  f.req.body = { title: "My copy" };
  const r = await f.invoke(copyPost);
  assert.equal(r.code, 201);
  const copy = (r.body as { list: Record<string, unknown> }).list;
  assert.equal(copy.scope, "personal");
  assert.equal(copy.customer_id, "cus1");
  assert.equal(copy.published, false);
  assert.deepEqual(copy.items, [{ variant_id: "v1", quantity: 3 }]);
  (f.rows[4].items as { quantity: number }[])[0].quantity = 99;
  assert.equal((copy.items as { quantity: number }[])[0].quantity, 3);
});
test("disabled feature preserves data and rejects new personal list; spoofed ownership is rejected", async () => {
  const f = fixture();
  f.settings.enabled = false;
  f.req.body = { title: "No" };
  await assert.rejects(() => f.invoke(personalCreate));
  f.settings.enabled = true;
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
test("native merchant can inspect every list and persist independent usage toggles while disabled", async () => {
  const f = fixture();
  f.req.auth_context = {
    ...f.req.auth_context,
    actor_type: "user",
    actor_id: "user1",
  };
  f.req.query = {};
  let r = await f.invoke(adminGet);
  assert.equal((r.body as { count: number }).count, 6);
  f.req.body = { enabled: false, company_enabled: false };
  await f.invoke(settingsPost);
  assert.equal(f.settings.enabled, false);
  assert.equal(f.settings.personal_enabled, true);
  assert.equal(f.settings.company_enabled, false);
  f.req.body = { enabled: true };
  await f.invoke(settingsPost);
  assert.equal(f.settings.enabled, true);
  assert.equal(f.settings.company_enabled, false);
  f.req.auth_context = {
    ...f.req.auth_context,
    actor_type: "user",
    actor_id: "gone_user",
  };
  await assert.rejects(() => f.invoke(adminGet));
});
