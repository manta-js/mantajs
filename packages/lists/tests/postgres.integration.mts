import test from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { createRequire } from "node:module";
import { MedusaApp, MedusaAppMigrateUp } from "@medusajs/framework/modules-sdk";
import { createMedusaContainer } from "@medusajs/framework/utils";
import { asValue } from "@medusajs/framework/awilix";
import { Client } from "pg";
import type ListsService from "../src/modules/lists/service";

// Dedicated opt-in suite: caller provisions and destroys its own database.
test("compiled native Lists module migrates, persists independent copies and rolls back a failing batch", async () => {
  assert.ok(process.env.LISTS_TEST_DATABASE_URL, "An isolated PostgreSQL URL is required");
  const sharedContainer = createMedusaContainer();
  sharedContainer.register({
    logger: asValue({ info: console.info, warn: console.warn, error: console.error, debug() {} }),
    configModule: asValue({ featureFlags: {}, projectConfig: { workerMode: "server" } }),
  });
  const options = {
    sharedContainer,
    cwd: resolve(import.meta.dirname, ".."),
    workerMode: "server" as const,
    sharedResourcesConfig: { database: { clientUrl: process.env.LISTS_TEST_DATABASE_URL, pool: { min: 0, max: 3 } } },
    modulesConfig: { lists: { resolve: createRequire(import.meta.url).resolve("@mantajs/lists/modules/lists") } },
  };
  await MedusaAppMigrateUp(options);
  const app = await MedusaApp(options);
  const sql = new Client({ connectionString: process.env.LISTS_TEST_DATABASE_URL });
  await sql.connect();
  try {
    await app.onApplicationStart();
    const lists = app.sharedContainer!.resolve<ListsService>("lists");
    const source = await lists.createSavedLists({ scope: "personal", customer_id: "cus_1", company_id: null, title: "Original", published: false });
    const item = await lists.createSavedListItems({ list_id: source.id, variant_id: "variant_1", quantity: 2 });
    const copy = await lists.copySavedList({ scope: "personal", customer_id: "cus_2", company_id: null, title: "Copy", published: false }, [{ variant_id: item.variant_id, quantity: item.quantity }]);
    assert.equal(copy.items.length, 1);
    assert.notEqual(copy.id, source.id);
    assert.notEqual(copy.items[0].id, item.id);
    const [searched, searchCount] = await lists.listAndCountSavedLists({
      scope: "personal", $or: [{ title: { $ilike: "%ORIG%" } }, { id: { $ilike: "%ORIG%" } }],
    }, { take: 1, skip: 0, order: { title: "ASC", id: "DESC" } });
    assert.equal(searchCount, 1);
    assert.equal(searched[0].id, source.id);
    await lists.createSavedLists({ scope: "template", customer_id: null, company_id: null, title: "Percent%", published: true });
    const [literal, literalCount] = await lists.listAndCountSavedLists({ title: { $ilike: "%\\%%" } });
    assert.equal(literalCount, 1);
    assert.equal(literal[0].title, "Percent%");
    await lists.updateSavedListItems({ id: item.id, quantity: 9 });
    assert.equal((await lists.retrieveSavedList(copy.id, { relations: ["items"] })).items[0].quantity, 2);
    const before = await lists.listAndCountSavedLists({});
    await assert.rejects(() => lists.copySavedList({ scope: "personal", customer_id: "cus_2", company_id: null, title: "Must rollback", published: false }, [{ variant_id: "valid", quantity: 1 }, { variant_id: "invalid", quantity: 0 }]));
    assert.equal((await lists.listAndCountSavedLists({}))[1], before[1], "failed item rolls back the newly created list");
    assert.equal((await sql.query("select count(*)::int as count from saved_list_item where variant_id = 'valid'")).rows[0].count, 0);
    await app.runMigrations();
    const preserved = await lists.retrieveSavedList(source.id, { relations: ["items"] });
    assert.equal(preserved.items[0].quantity, 9);
    assert.equal((await lists.retrieveSavedList(copy.id, { relations: ["items"] })).items[0].quantity, 2);
    await lists.softDeleteSavedListItems(item.id);
    await lists.createSavedListItems({ list_id: source.id, variant_id: "variant_1", quantity: 3 });
    assert.equal((await lists.retrieveSavedList(source.id, { relations: ["items"] })).items.length, 1);
  } finally {
    await sql.end();
    await app.onApplicationPrepareShutdown();
    await app.onApplicationShutdown();
  }
});
