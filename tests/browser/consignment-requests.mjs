import assert from "node:assert/strict";
import { mkdir, readFile, writeFile, readdir } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { chromium, expect } from "@playwright/test";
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
assert.ok(process.argv.slice(2).every((a) => a === "--capture"));
const stamp = Date.now(),
  out = path.join(
    episode,
    capture
      ? "captures/increment-02"
      : `preuves/${process.env.CONSIGNMENT_PROOF_INCREMENT || "increment-04"}/request-browser-smoke-${stamp}`,
  );
if (capture) {
  try {
    assert.equal(
      (await readdir(out)).length,
      0,
      "Capture directory already contains immutable files",
    );
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
}
await mkdir(out, { recursive: true });
const db = await database(),
  request = await api();
let ownedCompany, ownedLocation, ownedProduct, store;
const ownedRequests = [],
  images = [],
  errors = [];
const prefix = `request-smoke-${stamp}`;
const post = (route, body) => request(route, { method: "POST", body });
async function stock() {
  const out = {};
  for (const table of ["inventory_level", "reservation_item"])
    out[table] = (await db.query(`SELECT * FROM ${table} ORDER BY id`)).rows;
  return JSON.stringify(out);
}
async function fullCheckpoint() {
  return {
    ...(await checkpoint(db)),
    requests: (await db.query("SELECT * FROM consignment_request ORDER BY id"))
      .rows,
    lines: (
      await db.query("SELECT * FROM consignment_request_line ORDER BY id")
    ).rows,
    reservations: (await db.query("SELECT * FROM reservation_item ORDER BY id"))
      .rows,
  };
}
const baseline = await stock();
const privateBefore = path.join(
  episode,
  ".private",
  `increment-02-${capture ? "capture" : stamp}-before.json`,
);
await writeFile(
  privateBefore,
  JSON.stringify(await fullCheckpoint(), null, 2),
  { flag: "wx", mode: 0o600 },
);
if (capture) {
  const stores = (await request("/admin/consignment/stores")).data.stores;
  store = stores.find(
    (s) => s.name === "Atlas Centre" && s.company.name === "Atlas",
  );
  assert.ok(store);
  assert.equal(
    (await request(`/admin/consignment/stores/${store.id}/operations`)).data
      .count,
    0,
    "Capture requires Atlas Centre without requests",
  );
  const north = (
    await db.query(
      "SELECT stocked_quantity FROM inventory_level WHERE inventory_item_id=$1 AND location_id=$2 AND deleted_at IS NULL",
      [fixture.inventory_item_id, fixture.locations["Warehouse North"].id],
    )
  ).rows[0];
  assert.equal(Number(north.stocked_quantity), 100);
} else {
  const c = await post("/admin/b2b/companies", {
    name: "Request Smoke Company",
    slug: prefix,
    currency_code: "eur",
  });
  assert.equal(c.status, 201);
  ownedCompany = c.data.company.id;
  const l = await post("/admin/stock-locations", {
    name: "Request Smoke Store",
  });
  assert.equal(l.status, 200);
  ownedLocation = l.data.stock_location.id;
  const s = await post("/admin/consignment/stores", {
    company_id: ownedCompany,
    stock_location_id: ownedLocation,
  });
  assert.equal(s.status, 200);
  store = s.data.store;
  assert.equal(
    (
      await post(
        `/admin/inventory-items/${fixture.inventory_item_id}/location-levels`,
        { location_id: store.id, stocked_quantity: 0 },
      )
    ).status,
    200,
  );
  const p = await post("/admin/products", {
    title: "Smoke Accessory",
    handle: prefix,
    options: [{ title: "Size", values: ["One"] }],
    variants: [
      {
        title: "Smoke Accessory One",
        sku: prefix,
        manage_inventory: false,
        options: { Size: "One" },
        prices: [],
      },
    ],
  });
  assert.equal(p.status, 200);
  ownedProduct = p.data.product.id;
}
const afterSetup = await stock();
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
page.on("pageerror", (e) => errors.push(e.message));
async function shot(name) {
  await page.waitForTimeout(capture ? 1500 : 250);
  await page.screenshot({
    path: path.join(out, name + ".png"),
    fullPage: true,
    animations: "disabled",
  });
  images.push(name + ".png");
}
async function line(search, title, quantity) {
  await page.getByLabel("Search variants", { exact: true }).fill(search);
  await page.getByRole("button", { name: new RegExp(title) }).click();
  await page.getByLabel("Quantity", { exact: true }).fill(String(quantity));
  await page.getByRole("button", { name: "Add line", exact: true }).click();
}
async function openForm() {
  await page
    .getByRole("button", { name: "Create request", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Create request", exact: true })
    .waitFor();
  await page
    .getByText(store.company.name + " · " + store.name, { exact: true })
    .waitFor();
}
async function save() {
  await page.getByRole("button", { name: "Save request", exact: true }).click();
  await page.waitForURL(/\/consignment\/operations\//);
  await page
    .getByRole("heading", { name: "Consignment request", exact: true })
    .waitFor();
  const id = page.url().split("/").pop();
  ownedRequests.push(id);
  return id;
}
async function state(text) {
  await page.getByText(text, { exact: true }).waitFor();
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
  await page.getByRole("link", { name: store.name, exact: true }).click();
  await page.getByRole("heading", { name: store.name, exact: true }).waitFor();
  await page.getByRole("cell", { name: "0", exact: true }).waitFor();
  await shot("01-store-native-stock-zero");
  await openForm();
  await line("Basket Runner", "Basket Runner 42", 15);
  if (!capture) {
    await line("Smoke Accessory", "Smoke Accessory One", 3);
    await page
      .getByRole("button", { name: "Remove Smoke Accessory One", exact: true })
      .click();
    await line("Smoke Accessory", "Smoke Accessory One", 3);
  }
  await shot("02-request-form");
  const approvedId = await save();
  await state("Draft");
  assert.equal(await page.locator("tbody tr").count(), capture ? 1 : 2);
  await shot("03-draft");
  await page.getByRole("button", { name: "Submit", exact: true }).click();
  await state("Submitted");
  await shot("04-submitted");
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Confirm approval", exact: true })
    .click();
  await state("Approved");
  await page.getByText(/^Approved by .+ on .+ UTC$/).waitFor();
  const actorDate = await page.getByText(/^Approved by /).innerText();
  assert.ok(actorDate.includes("Synthetic Admin"));
  assert.ok(!actorDate.includes("user_"));
  await shot("05-approved-actor-date");
  await page.reload();
  await state("Approved");
  assert.equal(await page.getByText(/^Approved by /).innerText(), actorDate);
  assert.equal(
    await page.getByRole("button", { name: "Prepare", exact: true }).count(),
    1,
  );
  await shot("06-approved-refreshed");
  await page.setViewportSize({ width: 390, height: 844 });
  await shot("07-mobile-approved");
  await page.getByRole("link", { name: "Back to store", exact: true }).click();
  await page.getByRole("tab", { name: "Operations", exact: true }).waitFor();
  await page.getByRole("link", { name: "Request", exact: true }).waitFor();
  await shot("08-mobile-operations");
  await page.getByRole("link", { name: "Request", exact: true }).click();
  await state("Approved");
  await page.getByRole("link", { name: "Back to store", exact: true }).click();
  await page.getByRole("tab", { name: "Stock", exact: true }).click();
  await page.getByRole("cell", { name: "0", exact: true }).waitFor();
  await shot("09-mobile-stock-zero");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openForm();
  await line("Basket Runner", "Basket Runner 42", 4);
  const rejectedId = await save();
  await page.getByRole("button", { name: "Submit", exact: true }).click();
  await state("Submitted");
  await page.getByRole("button", { name: "Reject", exact: true }).click();
  assert.ok(
    await page
      .getByRole("button", { name: "Confirm rejection", exact: true })
      .isDisabled(),
  );
  await page
    .getByLabel("Rejection reason", { exact: true })
    .fill("Store already has enough of this variant.");
  await shot("10-rejection-reason");
  await page
    .getByRole("button", { name: "Confirm rejection", exact: true })
    .click();
  await state("Rejected");
  await page
    .getByText("Reason: Store already has enough of this variant.", {
      exact: true,
    })
    .waitFor();
  await shot("11-rejected");
  await page.reload();
  await state("Rejected");
  await page.getByText(/^Rejected by .+ on .+ UTC$/).waitFor();
  await page.getByRole("link", { name: "Back to store", exact: true }).click();
  await expect(
    page.getByRole("link", { name: "Request", exact: true }),
  ).toHaveCount(2);
  await shot("12-operations-decisions");
  await page.getByRole("tab", { name: "Stock", exact: true }).click();
  await page.getByRole("cell", { name: "0", exact: true }).waitFor();
  await page.reload();
  await page.getByRole("cell", { name: "0", exact: true }).waitFor();
  await shot("13-stock-unchanged-refreshed");
  if (!capture) {
    await page.goto(base + "/app/consignment/operations/" + approvedId);
    await state("Approved");
    await page
      .getByRole("button", { name: "Cancel request", exact: true })
      .click();
    await page.getByRole("alertdialog").waitFor();
    await shot("cancel-native-confirmation");
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Cancel request", exact: true })
      .click();
    await state("Cancelled");
    assert.equal(await page.getByText(/^Approved by /).innerText(), actorDate);
    await page.reload();
    await state("Cancelled");
  }
  await page.goto(base + "/app/inventory/" + fixture.inventory_item_id);
  await page.getByText("Warehouse North", { exact: true }).first().waitFor();
  await page.getByText("Atlas Centre", { exact: true }).first().waitFor();
  await shot("14-native-inventory");
  assert.equal(await stock(), afterSetup);
  assert.deepEqual(errors, []);
  assert.ok(
    !/creq_|crline_|variant_|bcomp_/.test(
      await page.locator("body").innerText(),
    ),
  );
  await writeFile(
    path.join(
      episode,
      ".private",
      `increment-02-${capture ? "capture" : stamp}-after.json`,
    ),
    JSON.stringify(await fullCheckpoint(), null, 2),
    { flag: "wx", mode: 0o600 },
  );
  await writeFile(
    path.join(out, "result.json"),
    JSON.stringify(
      {
        at: new Date().toISOString(),
        mode: capture ? "capture" : "smoke",
        screenshots: images,
        approved_actor_date: actorDate,
        desktop: true,
        mobile: true,
        multiline: !capture,
        refresh: true,
        internal_submission: true,
        rejection_reason: "Store already has enough of this variant.",
        inventory_levels_and_reservations_unchanged: true,
        browser_errors: errors,
      },
      null,
      2,
    ),
    { flag: "wx" },
  );
  if (capture)
    await writeFile(
      path.join(episode, ".private/increment-02-capture-owned.json"),
      JSON.stringify(
        { episode, requests: ownedRequests, store: store.id },
        null,
        2,
      ),
      { flag: "wx", mode: 0o600 },
    );
  console.log(
    `PASS increment-2 ${capture ? "capture" : "smoke"}: form, submit, approve, real actor/date, refresh, rejection, native navigation, mobile, inventory unchanged`,
  );
} catch (error) {
  await page.screenshot({
    path: path.join(episode, ".private/increment-02-browser-failure.png"),
    fullPage: true,
  });
  await writeFile(
    path.join(episode, ".private/increment-02-browser-failure.txt"),
    await page.locator("body").innerText(),
  );
  throw error;
} finally {
  const video = page.video();
  await context.close();
  await browser.close();
  if (capture && video) {
    const source = await video.path();
    const result = spawnSync(
      "ffmpeg",
      [
        "-y",
        "-i",
        source,
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        path.join(out, "admin-demo.mp4"),
      ],
      { stdio: "ignore" },
    );
    assert.equal(result.status, 0, "Video conversion failed");
  }
  if (!capture) {
    // Clean only this run's request records, even after a UI failure before navigation.
    const all = (
      await db.query(
        "SELECT id FROM consignment_request WHERE stock_location_id=$1 AND company_id=$2",
        [ownedLocation, ownedCompany],
      )
    ).rows.map((r) => r.id);
    await db.query("DELETE FROM consignment_request WHERE id=ANY($1)", [all]);
    await db.query(
      "DELETE FROM consignment_company_stock_location WHERE stock_location_id=$1 AND b2b_company_id=$2",
      [ownedLocation, ownedCompany],
    );
    if (ownedLocation) {
      await request(
        `/admin/inventory-items/${fixture.inventory_item_id}/location-levels/${ownedLocation}`,
        { method: "DELETE" },
      );
      await request(`/admin/stock-locations/${ownedLocation}`, {
        method: "DELETE",
      });
    }
    if (ownedCompany)
      await db.query("DELETE FROM b2b_company WHERE id=$1", [ownedCompany]);
    if (ownedProduct)
      await request(`/admin/products/${ownedProduct}`, { method: "DELETE" });
    // Native deletion soft-deletes its owned zero level; compare all pre-existing stock rows.
    const now = JSON.parse(await stock()),
      before = JSON.parse(baseline);
    now.inventory_level = now.inventory_level.filter(
      (l) => l.location_id !== ownedLocation,
    );
    assert.deepEqual(now, before);
  }
  await db.end();
}
