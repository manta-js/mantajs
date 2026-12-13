import assert from "node:assert/strict";
import { test } from "node:test";
import { Modules } from "@medusajs/framework/utils";
import { RawQueryFragment } from "@medusajs/framework/mikro-orm/core";
import { storeCollection } from "../../src/negotiation/lib/api";
import { storeCollection as quoteCollection } from "../../src/negotiation/lib/quote-api";

type Row = Record<string, any>;
function matches(row: Row, filters: Row): boolean {
  return Object.entries(filters).every(([key, value]) => {
    if (key === "$or") return value.some((branch: Row) => matches(row, branch));
    const fragment = RawQueryFragment.getKnownFragment(key, false);
    if (fragment) {
      // This fixture models the Store snapshot SQL predicate. The real JSONB
      // translation is checked independently by the native PostgreSQL recipe.
      assert.match(fragment.sql, /published_snapshot\s*<>\s*'null'::jsonb/);
      return row.published_snapshot !== null && row.published_snapshot !== undefined;
    }
    if (Array.isArray(value)) return value.includes(row[key]);
    if (value && typeof value === "object" && "$ne" in value) {
      // JSONB literal null occupies a SQL value: IS NOT NULL must match it.
      if (key === "published_snapshot" && value.$ne === null && row.snapshot_storage === "json-null") return true;
      return (row[key] ?? null) !== value.$ne;
    }
    return row[key] === value;
  });
}
function releaseFragments(filters: Row) {
  for (const [key, value] of Object.entries(filters)) {
    if (RawQueryFragment.isKnownFragment(key)) RawQueryFragment.remove(key);
    if (key === "$or") value.forEach(releaseFragments);
  }
}
function fixture(options: { features?: string[]; active?: boolean; suspended?: boolean } = {}) {
  const rows: Row[] = Array.from({ length: 137 }, (_, index) => ({
    id: `proposal_${String(index).padStart(3, "0")}`,
    company_id: "company",
    origin: index % 2 ? "customer" : "merchant",
    stage: "negotiation",
    status: "published",
    created_at: "2026-12-09T12:00:00Z",
    published_snapshot: { items: [], total: index, currency_code: "eur" },
    revision: 1,
  }));
  rows.push(
    { ...rows[0], id: "foreign", company_id: "foreign_company" },
    { ...rows[0], id: "unshared", published_snapshot: null },
    { ...rows[0], id: "preparation", stage: "preparation" },
    { ...rows[0], id: "private_closed", stage: "closed", status: "withdrawn", published_snapshot: null },
    { ...rows[0], id: "private_json_null", published_snapshot: null, snapshot_storage: "json-null" },
    { ...rows[0], id: "unsupported_status", status: "unknown" },
    { ...rows[1], id: "customer_request", status: "requested", published_snapshot: null },
    { ...rows[0], id: "revision", status: "draft" },
    { ...rows[0], id: "confirmed", status: "confirmed", stage: "ordered", published_snapshot: null },
  );
  let listCalls = 0;
  const list = async (filters: Row, config: Row) => {
    listCalls++;
    const selected = rows.filter((row) => matches(row, filters)).sort((a, b) => {
      for (const [key, direction] of Object.entries(config.order ?? {})) {
        const comparison = String(a[key]).localeCompare(String(b[key]));
        if (comparison) return direction === "ASC" ? comparison : -comparison;
      }
      return 0;
    });
    // The real ORM consumes fragment keys during execution; this fake reader
    // must release them as well instead of leaking cache entries between tests.
    releaseFragments(filters);
    return [selected.slice(config.skip ?? 0, (config.skip ?? 0) + config.take), selected.length];
  };
  const engine = {
    negotiationFeatures: new Set(options.features ?? ["quotation", "sales-proposals"]),
    listAndCountPropositions: list,
    listPropositions: async (filters: Row, config: Row) => (await list(filters, config))[0],
    listPropositionPlacementAttempts: async () => [], listPropositionAcceptances: async () => [], listQuoteMessages: async () => [],
  };
  const scope = {
    hasRegistration: () => false,
    resolve(key: string) {
      if (key === Modules.CUSTOMER) return { retrieveCustomer: async () => ({ id: "buyer" }) };
      if (key === "b2b_core") return {
        retrieveCompany: async () => ({ id: "company", status: options.suspended ? "suspended" : "active" }),
        listBuyers: async () => options.active === false ? [] : [{ company_id: "company", customer_id: "buyer", active: true }],
      };
      if (key === "b2b_proposition_management") return engine;
      throw new Error(`Unexpected dependency ${key}`);
    },
  };
  return {
    calls: () => listCalls,
    async read(query = {}, handler = storeCollection) {
      let payload!: { propositions: Row[]; quotes?: Row[]; count: number; offset: number; limit: number };
      await handler({ scope, query, method: "GET", params: { company_id: "company" }, auth_context: { actor_id: "buyer" } } as any,
        { json(value: typeof payload) { payload = value; return this; } } as any);
      return payload;
    },
  };
}

test("Store offers paginate all visible rows beyond 100 with one stable count and no overlap", async () => {
  const f = fixture();
  const pages = await Promise.all([0, 50, 100].map((offset) => f.read({ offset: String(offset), limit: "50" })));
  for (const [index, page] of pages.entries()) {
    assert.equal(page.count, 140);
    assert.equal(page.offset, index * 50);
    assert.equal(page.limit, 50);
  }
  assert.deepEqual(pages.map((page) => page.propositions.length), [50, 50, 40]);
  const ids = pages.flatMap((page) => page.propositions.map((row: Row) => row.id));
  assert.equal(new Set(ids).size, 140);
  assert.ok(ids.includes("customer_request") && ids.includes("revision") && ids.includes("confirmed"));
  for (const hidden of ["foreign", "unshared", "preparation", "private_closed", "private_json_null", "unsupported_status"])
    assert.ok(!ids.includes(hidden));
  assert.equal(ids[0], "revision", "Equal creation times use the ID tie-breaker");
});

test("Store does not count a merchant JSONB null snapshot as a shared offer", async () => {
  const page = await fixture().read({ limit: 100 });
  assert.equal(page.count, 140);
  assert.ok(page.propositions.every(row => row.id !== "private_json_null"));
});

test("Store defaults and empty deep pages retain pagination metadata", async () => {
  const f = fixture();
  const first = await f.read();
  assert.equal(first.offset, 0);
  assert.equal(first.limit, 50);
  const beyond = await f.read({ offset: "1000", limit: "100" });
  assert.deepEqual(beyond, { propositions: [], count: 140, offset: 1000, limit: 100 });
  const disabled = await fixture({ features: [] }).read();
  assert.deepEqual(disabled, { propositions: [], count: 0, offset: 0, limit: 50 });
});

test("Store count includes only enabled negotiation origins", async () => {
  const page = await fixture({ features: ["quotation"] }).read({ limit: 100 });
  assert.equal(page.count, 69);
  assert.equal(page.propositions.length, 69);
  assert.ok(page.propositions.every((row: Row) => row.origin === "customer"));
});

test("Store quote aliases retain collection and pagination contracts", async () => {
  const page = await fixture().read({ offset: "100", limit: "100" }, quoteCollection);
  assert.equal(page.count, 140);
  assert.equal(page.offset, 100);
  assert.equal(page.limit, 100);
  assert.equal(page.quotes, page.propositions);
});

test("Store rejects invalid pagination before reading the collection", async () => {
  for (const query of [{ offset: -1 }, { offset: 100001 }, { offset: 1.5 }, { offset: "no" }, { limit: 0 }, { limit: 101 }, { limit: 1.5 }, { limit: "no" }, { limit: "Infinity" }, { company_id: "foreign" }]) {
    const f = fixture();
    await assert.rejects(() => f.read(query), /Invalid pagination/);
    assert.equal(f.calls(), 0);
  }
});

test("Revoked Buyers and suspended Companies cannot read offers or their count", async () => {
  for (const options of [{ active: false }, { suspended: true }]) {
    const f = fixture(options);
    await assert.rejects(() => f.read(), /Company access is not available/);
    assert.equal(f.calls(), 0);
  }
});
