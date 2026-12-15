import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { MedusaApp, MedusaAppMigrateUp } from "@medusajs/framework/modules-sdk";
import { createMedusaContainer, ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { asValue } from "@medusajs/framework/awilix";
import { knex } from "knex";
import { adminListSummaries } from "../src/lib/admin-list-summary";

// Native Product 2.23.1 and Lists migrations, not handcrafted lookalike tables.
test("page summaries use real native Product/Lists schemas and preserve filtered counts", async () => {
  assert.ok(process.env.LISTS_TEST_DATABASE_URL);
  assert.ok(process.env.LISTS_TEST_MODULE_PATH);
  const sharedContainer = createMedusaContainer();
  sharedContainer.register({ logger: asValue({ info() {}, warn() {}, error: console.error, debug() {} }), configModule: asValue({ featureFlags: {}, projectConfig: { workerMode: "server" } }) });
  const options = { sharedContainer, cwd: process.cwd(), workerMode: "server" as const,
    sharedResourcesConfig: { database: { clientUrl: process.env.LISTS_TEST_DATABASE_URL, pool: { min: 0, max: 3 } } },
    modulesConfig: { product: { resolve: createRequire(import.meta.url).resolve("@medusajs/product") }, lists: { resolve: process.env.LISTS_TEST_MODULE_PATH } },
  };
  await MedusaAppMigrateUp(options);
  const app = await MedusaApp(options);
  const db = knex({ client: "pg", connection: process.env.LISTS_TEST_DATABASE_URL, pool: { min: 0, max: 2 } });
  const scope = createMedusaContainer();scope.register({ [ContainerRegistrationKeys.PG_CONNECTION]: asValue(db) });
  try {
    await app.onApplicationStart();
    const lists = app.sharedContainer!.resolve<any>("lists"), products = app.sharedContainer!.resolve<any>("product");
    const first = await products.createProducts({ title: "First", handle: "summary-first" });
    const second = await products.createProducts({ title: "Second", handle: "summary-second" });
    const variants = await products.createProductVariants([{ title: "A", product_id: first.id }, { title: "B", product_id: first.id }, { title: "C", product_id: second.id }]);
    const make = (title: string, company = "co_1") => lists.createSavedLists({ scope: "company", company_id: company, customer_id: null, published: false, title });
    const metrics = await make("AA Metrics"), offpage = await make("ZZ Offpage"), foreign = await make("Foreign", "co_2"), empty = await make("Empty");
    await lists.createSavedListItems(variants.map((variant: any, i: number) => ({ list_id: metrics.id, variant_id: variant.id, quantity: [2, 4, 6][i] })));
    await lists.createSavedListItems({ list_id: offpage.id, variant_id: variants[0].id, quantity: 99 });
    await lists.createSavedListItems({ list_id: foreign.id, variant_id: variants[0].id, quantity: 77 });
    const [page, count] = await lists.listAndCountSavedLists({ scope: "company", company_id: "co_1" }, { take: 1, skip: 0, order: { title: "ASC" } });
    assert.equal(count, 3);assert.equal(page.length, 1);assert.equal(page[0].id, metrics.id);assert.equal(page[0].items, undefined);
    const summary = await adminListSummaries(scope, page.map((row: any) => row.id));
    assert.equal(summary.size, 1);assert.deepEqual(summary.get(metrics.id), { product_count: 2, reference_count: 3, quantity_total: 12 });
    assert.equal(summary.has(foreign.id), false);assert.equal(summary.has(offpage.id), false);
    assert.deepEqual((await adminListSummaries(scope, [empty.id])).get(empty.id), { product_count: 0, reference_count: 0, quantity_total: 0 });
    const missing = await make("Missing");await lists.createSavedListItems({ list_id: missing.id, variant_id: "variant_missing", quantity: 8 });
    assert.deepEqual((await adminListSummaries(scope, [missing.id])).get(missing.id), { product_count: null, reference_count: 1, quantity_total: 8 });
    await products.softDeleteProductVariants(variants[2].id);
    assert.deepEqual((await adminListSummaries(scope, [metrics.id])).get(metrics.id), { product_count: null, reference_count: 3, quantity_total: 12 });
    const removed = await lists.createSavedListItems({ list_id: empty.id, variant_id: "variant_removed", quantity: 5 });await lists.softDeleteSavedListItems(removed.id);
    assert.deepEqual((await adminListSummaries(scope, [empty.id])).get(empty.id), { product_count: 0, reference_count: 0, quantity_total: 0 });
    const large = await make("Large");
    const many = await products.createProductVariants(Array.from({ length: 160 }, (_, index) => ({ title: `Large ${index}`, product_id: first.id })));
    await lists.createSavedListItems(many.map((variant: any) => ({ list_id: large.id, variant_id: variant.id, quantity: 2 })));
    assert.deepEqual((await adminListSummaries(scope, [large.id])).get(large.id), { product_count: 1, reference_count: 160, quantity_total: 320 });
    const index = await db.raw("select indexdef from pg_indexes where tablename='saved_list_item' and indexname='IDX_saved_list_variant'");
    assert.match(index.rows[0].indexdef, /\(list_id, variant_id\)/);assert.match(index.rows[0].indexdef, /deleted_at IS NULL/);
  } finally { await db.destroy();await app.onApplicationPrepareShutdown();await app.onApplicationShutdown(); }
});
