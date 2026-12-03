import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { MedusaModule } from "@medusajs/framework/modules-sdk";
import { graphSeed, MedusaError } from "@medusajs/framework/utils";
import { companySearchEvents, ingestCompanySearchEvent } from "../src/lib/company-search-events";

// Exercise the actual subscriber registrations, including the native subscriber.
// A duplicate native registration would still fail during CLI seed/bootstrap.
const registrations = (async () => {
  (global as any).MedusaModule ??= MedusaModule;
  await import("../src/search/b2b-company.js");
  const native: any = await import("@medusajs/medusa/subscribers/search-ingestion");
  const nativeHandler = typeof native.default === "function" ? native.default : native.default.default;
  const nativeConfig = native.config ?? native.default.config;
  const own: any = existsSync(`${__dirname}/../src/subscribers/company-search.ts`)
    ? await import("../src/subscribers/company-search.ts") : null;
  return { nativeHandler, nativeConfig, own };
})();
async function deliver(event: any, search: any) {
  const { nativeHandler, nativeConfig, own } = await registrations;
  const args: any = { event, container: { resolve: (key: string) => key === "search" ? search : { raw: async () => ({ rows: [{ active_version: null, status: "pending" }] }) } } };
  if (nativeConfig.event.includes(event.name)) await nativeHandler(args);
  if (own?.config.event.includes(event.name)) await own.default(args);
}
for (const name of ["b2b_core.b2b-company.created", "b2b_core.b2b-company-address.updated", "b2b_core.b2b-buyer.created", "customer.updated"]) {
  test(`Company search bootstrap pending index is a no-op for ${name}`, async () => {
    let writes = 0;
    await deliver({ name, data: { id: "record" } }, {
      listIndexes: async () => [{ name: "b2b_company", status: "pending" }],
      ingest: async () => { writes++; throw new MedusaError(MedusaError.Types.NOT_FOUND, 'Search index "b2b_company" has no active version yet. It has to be migrated and seeded first.'); },
    });
    assert.equal(writes, 0);
  });
}
test("Company search bootstrap ready index awaits one native ingest with the original event", async () => {
  let settled = false;
  const event = { name: companySearchEvents[0], data: { id: "company" } };
  const writes: any[] = [];
  await deliver(event, {
    listIndexes: async () => [{ name: "b2b_company", status: "ready" }],
    ingest: async (value: any) => { writes.push(value); await Promise.resolve(); settled = true; },
  });
  assert.equal(writes.length, 1);
  assert.notEqual(writes[0].name, event.name, "Only the guarded private event enrolls in native indexing");
  assert.deepEqual(writes[0].data, event);
  assert.ok(settled);
});
test("Company search bootstrap does not swallow active provider or lifecycle lookup failures", async () => {
  const event = { name: companySearchEvents[0], data: { id: "company" } };
  for (const status of ["ready", "building", "error"]) {
    const failure = new Error(`active ${status} provider failed`);
    await assert.rejects(() => deliver(event, { listIndexes: async () => [{ name: "b2b_company", status }], ingest: async () => { throw failure; } }), (error) => error === failure);
  }
  const lookupFailure = new Error("Search registry unavailable");
  await assert.rejects(() => deliver(event, { listIndexes: async () => { throw lookupFailure; }, ingest: async () => undefined }), (error) => error === lookupFailure);
});
test("Company search bootstrap remains optional when no Search service is installed", async () => {
  await deliver({ name: companySearchEvents[0], data: { id: "company" } }, undefined);
});


test("Company search bootstrap waits for BUILDING/READY interleaving before acknowledging the event", async () => {
  const event = { name: companySearchEvents[0], data: { id: "company_changed_after_seed_read" } };
  const trace = ["mutation_committed"];
  let reads = 0;
  const search = {
    listIndexes: async () => [{ name: "b2b_company", status: "pending" }],
    ingest: async () => { trace.push("ingest_after_activation"); },
  };
  const container: any = { resolve: (key: string) => key === "search" ? search : { raw: async () => {
    if (++reads === 1) { trace.push("read_building"); return { rows: [{ active_version: null, status: "building" }] }; }
    trace.push("read_ready"); return { rows: [{ active_version: 1, status: "ready" }] };
  } } };
  await ingestCompanySearchEvent(event, container);
  assert.deepEqual(trace, ["mutation_committed", "read_building", "read_ready", "ingest_after_activation"]);
});
test("Company search bootstrap never acknowledges a BUILDING/ERROR index without activation", async () => {
  const event = { name: companySearchEvents[0], data: { id: "company" } };
  for (const status of ["building", "error", "ready"]) {
    let writes = 0;
    const search = { listIndexes: async () => [{ name: "b2b_company", status: "pending" }], ingest: async () => { writes++; } };
    const container: any = { resolve: (key: string) => key === "search" ? search : { raw: async () => ({ rows: [{ active_version: null, status }] }) } };
    await assert.rejects(() => (ingestCompanySearchEvent as any)(event, container, 0), /activation.*retry/i);
    assert.equal(writes, 0);
  }
});
test("Company search pending before seed starts is included by the native full graph projection", async () => {
  let readPending = false;
  const committedCompany = { id: "company", name: "Company changed before seed" };
  const search = { listIndexes: async () => [{ name: "b2b_company", status: "pending" }], ingest: async () => { throw new Error("Must not ingest before seed"); } };
  const container: any = { resolve: (key: string) => key === "search" ? search : { raw: async () => {
    readPending = true; return { rows: [{ active_version: null, status: "pending" }] };
  } } };
  await ingestCompanySearchEvent({ name: companySearchEvents[0], data: { id: committedCompany.id } }, container);
  assert.ok(readPending);
  let reads = 0;
  const seed = graphSeed({ fields: ["id", "name"] });
  const mutations: any[] = [];
  for await (const batch of seed({ index: { entity: "b2b_company", primary_key: "id" }, container: { query: { graph: async () => ({ data: reads++ ? [] : [committedCompany] }) } } } as any)) mutations.push(...batch);
  assert.deepEqual(mutations, [{ action: "upsert", documents: [committedCompany] }]);
});

test("Company search bootstrap exposes bookkeeping failures instead of treating them as an inactive index", async () => {
  const failure = new Error("Native search bookkeeping query failed");
  const search = { listIndexes: async () => [{ name: "b2b_company", status: "pending" }] };
  const container: any = { resolve: (key: string) => key === "search" ? search : { raw: async () => { throw failure; } } };
  await assert.rejects(() => ingestCompanySearchEvent({ name: companySearchEvents[0], data: { id: "company" } }, container), (error) => error === failure);
});


test("Pinned native Search persists BUILDING before the first graph seed read", () => {
  const source = readFileSync(path.join(path.dirname(require.resolve("@medusajs/search")), "utils/seeding.js"), "utf8");
  const building = source.indexOf("data: { status: index_1.SearchIndexState.BUILDING }");
  const graphRead = source.indexOf("await streamSeed(context", building);
  assert.ok(building >= 0 && graphRead > building, "Review the Search 2.23.1 lifecycle compatibility contract before changing this ordering");
});
