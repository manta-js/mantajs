import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "@playwright/test";
import {
  api,
  database,
  checkpoint,
  episode,
  base,
  fixture,
  credentials,
} from "../consignment/environment.mjs";
const capture = process.argv.includes("--capture");
const restore = process.argv.includes("--restore-capture");
assert.ok(
  process.argv
    .slice(2)
    .every((v) => ["--capture", "--restore-capture"].includes(v)),
  "Unknown argument",
);
assert.ok(!(capture && restore));
const db = await database();
const request = await api();
const manifestPath = path.join(episode, ".private/increment-01-capture.json");
if (restore) {
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  assert.equal(manifest.database, "consignment_plugin_p23");
  assert.equal(manifest.episode, episode);
  const now = await checkpoint(db);
  const baseline = JSON.parse(
    await readFile(
      path.join(episode, ".private/increment-01-capture-before.json"),
      "utf8",
    ),
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(now.inventory_level)),
    baseline.inventory_level,
    "Stock changed; refusing capture restore",
  );
  const { rows } = await db.query(
    "SELECT id,name,slug FROM b2b_company WHERE id=$1",
    [manifest.company],
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, "Atlas");
  assert.equal(rows[0].slug, "atlas");
  const { rows: links } = await db.query(
    "SELECT * FROM consignment_company_stock_location WHERE b2b_company_id=$1",
    [manifest.company],
  );
  assert.deepEqual(
    links.map((l) => l.stock_location_id).sort(),
    manifest.locations.slice().sort(),
  );
  // Refuse if later increments or other business resources reference this Company.
  for (const table of [
    "b2b_buyer",
    "b2b_company_address",
    "b2b_cart_context",
    "b2b_order_context",
  ]) {
    const result = await db.query(
      `SELECT count(*) FROM ${table} WHERE company_id=$1`,
      [manifest.company],
    );
    assert.equal(result.rows[0].count, "0");
  }
  await db.query("BEGIN");
  try {
    await db.query(
      "DELETE FROM consignment_company_stock_location WHERE b2b_company_id=$1",
      [manifest.company],
    );
    await db.query("DELETE FROM b2b_company WHERE id=$1", [manifest.company]);
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  }
  await writeFile(
    path.join(episode, ".private/increment-01-capture-restored.json"),
    JSON.stringify(await checkpoint(db), null, 2),
  );
  await db.end();
  console.log(
    "Capture-owned Atlas Company and two links removed; native stock preserved.",
  );
  process.exit(0);
}
const out = path.join(
  episode,
  capture ? "captures/increment-01" : "preuves/increment-01/browser-smoke",
);
await mkdir(out, { recursive: true });
const suffix = Date.now();
const companyName = capture ? "Atlas" : "Demo Company";
const slug = capture ? "atlas" : `smoke-company-${suffix}`;
const locationNames = capture
  ? ["Atlas Centre", "Atlas Nord"]
  : ["Demo Centre", "Demo Nord"];
const ownedLocations = [];
let ownedCompany;
const before = await checkpoint(db);
if (capture) {
  assert.equal(
    before.b2b_company.filter((c) => c.name === "Atlas" || c.slug === "atlas")
      .length,
    0,
    "Atlas already exists. Use guarded --restore-capture for a prior capture.",
  );
  const atlasIds = locationNames.map((name) => fixture.locations[name].id);
  assert.ok(
    !before.consignment_company_stock_location.some((l) =>
      atlasIds.includes(l.stock_location_id),
    ),
    "Atlas locations already linked",
  );
  assert.equal(
    (await request("/admin/consignment/stores")).data.count,
    0,
    "Capture expects an empty Consignment list",
  );
  await writeFile(
    path.join(episode, ".private/increment-01-capture-before.json"),
    JSON.stringify(before, null, 2),
  );
} else {
  for (const name of locationNames) {
    const result = await request("/admin/stock-locations", {
      method: "POST",
      body: { name },
    });
    assert.equal(result.status, 200);
    const id = result.data.stock_location.id;
    ownedLocations.push(id);
    const level = await request(
      `/admin/inventory-items/${fixture.inventory_item_id}/location-levels`,
      { method: "POST", body: { location_id: id, stocked_quantity: 0 } },
    );
    assert.equal(level.status, 200);
  }
}
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  locale: "en-US",
  ...(capture
    ? {
        recordVideo: {
          dir: path.join(out, "video"),
          size: { width: 1440, height: 1000 },
        },
      }
    : {}),
});
const page = await context.newPage();
page.setDefaultTimeout(30000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const images = [];
async function shot(name) {
  await page.waitForTimeout(300);
  await page.screenshot({
    path: path.join(out, name + ".png"),
    fullPage: true,
    animations: "disabled",
  });
  images.push(name + ".png");
}
async function choose(label, name) {
  await page.getByRole("combobox", { name: label, exact: true }).click();
  await page.getByRole("option", { name, exact: true }).click();
}
async function openAdd() {
  await page.getByRole("button", { name: "Add store", exact: true }).click();
  await page.getByRole("heading", { name: "Add store", exact: true }).waitFor();
}
async function saveStore() {
  await page.getByRole("button", { name: "Save store", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
}
try {
  await page.goto(base + "/app");
  await page.getByPlaceholder("Email", { exact: true }).fill(credentials.email);
  await page
    .getByPlaceholder("Password", { exact: true })
    .fill(credentials.password);
  await page.getByRole("button", { name: "Continue with Email" }).click();
  await page.getByText("Consignment", { exact: true }).first().waitFor();
  await page.getByText("Consignment", { exact: true }).first().click();
  await page
    .getByRole("heading", { name: "Consignment", exact: true })
    .waitFor();
  await page
    .getByText("No consignment stores yet. Add your first store.", {
      exact: true,
    })
    .waitFor();
  await shot("01-empty-native-navigation");
  await openAdd();
  await page
    .getByRole("button", { name: "Create company", exact: true })
    .click();
  await page.getByLabel("Name", { exact: true }).fill(companyName);
  await page.getByLabel("Slug", { exact: true }).fill(slug);
  assert.equal(
    await page.getByLabel("Currency", { exact: true }).inputValue(),
    "EUR",
  );
  assert.equal(await page.getByLabel("Email", { exact: true }).count(), 0);
  await shot("02-create-company");
  await page
    .getByRole("button", { name: "Create company", exact: true })
    .click();
  await page.getByRole("heading", { name: "Add store", exact: true }).waitFor();
  const created = (await request("/admin/b2b/companies")).data.companies.find(
    (c) => c.slug === slug,
  );
  assert.ok(created);
  ownedCompany = created.id;
  if (capture)
    await writeFile(
      manifestPath,
      JSON.stringify(
        {
          episode,
          database: "consignment_plugin_p23",
          company: ownedCompany,
          locations: locationNames.map((n) => fixture.locations[n].id),
        },
        null,
        2,
      ),
    );
  await choose("Stock location", locationNames[0]);
  await shot("03-add-centre");
  await saveStore();
  await page
    .getByRole("link", { name: locationNames[0], exact: true })
    .waitFor();
  await shot("04-first-store");
  await openAdd();
  await choose("Company", companyName);
  await choose("Stock location", locationNames[1]);
  await shot("05-add-nord");
  await saveStore();
  await page
    .getByRole("link", { name: locationNames[1], exact: true })
    .waitFor();
  await page.reload();
  await page
    .getByRole("link", { name: locationNames[0], exact: true })
    .waitFor();
  assert.equal(await page.locator("tbody tr").count(), 2);
  await shot("06-two-stores-persisted");
  // Same pair through the real contextual form, followed by another server reread.
  await openAdd();
  await choose("Company", companyName);
  await choose("Stock location", locationNames[0]);
  await saveStore();
  await page.reload();
  await page
    .getByRole("link", { name: locationNames[0], exact: true })
    .waitFor();
  assert.equal(await page.locator("tbody tr").count(), 2);
  if (!capture) {
    await openAdd();
    await choose("Company", companyName);
    await choose("Stock location", "Warehouse North");
    await page.getByRole("button", { name: "Save store", exact: true }).click();
    await page
      .getByRole("alert")
      .filter({ hasText: "supplies a sales channel" })
      .waitFor();
    await shot("error-web-location");
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await openAdd();
    await page
      .getByRole("button", { name: "Create company", exact: true })
      .click();
    await page.getByLabel("Name", { exact: true }).fill(companyName);
    await page.getByLabel("Slug", { exact: true }).fill(slug);
    await page
      .getByRole("button", { name: "Create company", exact: true })
      .click();
    await page
      .getByRole("alert")
      .filter({ hasText: "choose a unique slug" })
      .waitFor();
    await shot("error-company-slug-collision");
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
  }
  await page.getByRole("link", { name: locationNames[0], exact: true }).click();
  await page
    .getByRole("heading", { name: locationNames[0], exact: true })
    .waitFor();
  await page
    .getByRole("cell", { name: "Basket Runner 42", exact: true })
    .waitFor();
  await page.getByRole("cell", { name: "0", exact: true }).waitFor();
  await shot("07-centre-stock-zero");
  assert.equal(
    await page
      .getByRole("button", { name: "Create request", exact: true })
      .count(),
    0,
  );
  await page.getByRole("tab", { name: "Operations", exact: true }).click();
  await page.getByText("No operations yet.", { exact: true }).waitFor();
  await shot("08-operations-empty");
  await page.setViewportSize({ width: 390, height: 844 });
  await shot("09-mobile-operations");
  await page.getByRole("tab", { name: "Stock", exact: true }).click();
  await page.getByRole("cell", { name: "0", exact: true }).waitFor();
  await shot("10-mobile-stock");
  await page
    .getByRole("link", { name: "Back to Consignment", exact: true })
    .click();
  await page
    .getByRole("link", { name: locationNames[1], exact: true })
    .waitFor();
  await shot("11-mobile-list");
  // Verify the second location's native zero quantity too.
  await page.getByRole("link", { name: locationNames[1], exact: true }).click();
  await page.getByRole("cell", { name: "0", exact: true }).waitFor();
  assert.deepEqual(errors, []);
  const body = await page.locator("body").innerText();
  assert.ok(!/sloc_|bcomp_|iitem_|variant_|prod_/.test(body));
  const after = await checkpoint(db);
  assert.deepEqual(
    after.inventory_level.filter(
      (l) => !ownedLocations.includes(l.location_id),
    ),
    before.inventory_level,
  );
  for (const table of [
    "inventory_item",
    "product",
    "product_variant",
    "sales_channel_stock_location",
  ])
    assert.deepEqual(after[table], before[table]);
  if (capture)
    await writeFile(
      path.join(episode, ".private/increment-01-capture-after.json"),
      JSON.stringify(after, null, 2),
    );
  await writeFile(
    path.join(out, "result.json"),
    JSON.stringify(
      {
        checked_at: new Date().toISOString(),
        mode: capture ? "capture" : "smoke",
        screenshots: images,
        desktop: true,
        mobile: true,
        exactly_two_rows: true,
        refresh_persistence: true,
        replay: true,
        both_native_quantities: 0,
        operations_empty: true,
        browser_errors: errors,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(
    `PASS ${capture ? "capture" : "smoke"}: contextual company, two stores, refresh, replay, native zero stock, Operations empty, desktop/mobile.`,
  );
} catch (error) {
  await page.screenshot({
    path: path.join(episode, ".private/consignment-browser-failure.png"),
    fullPage: true,
  });
  await writeFile(
    path.join(episode, ".private/consignment-browser-failure.txt"),
    await page.locator("body").innerText(),
  );
  throw error;
} finally {
  await context.close();
  await browser.close();
  if (!capture) {
    await db.query(
      "DELETE FROM consignment_company_stock_location WHERE stock_location_id=ANY($1)",
      [ownedLocations],
    );
    for (const id of ownedLocations)
      assert.equal(
        (
          await request(
            `/admin/inventory-items/${fixture.inventory_item_id}/location-levels/${id}`,
            { method: "DELETE" },
          )
        ).status,
        200,
      );
    for (const id of ownedLocations)
      assert.equal(
        (await request(`/admin/stock-locations/${id}`, { method: "DELETE" }))
          .status,
        200,
      );
    if (ownedCompany)
      await db.query("DELETE FROM b2b_company WHERE id=$1", [ownedCompany]);
  }
  await db.end();
}
