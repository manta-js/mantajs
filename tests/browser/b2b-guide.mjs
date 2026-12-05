import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { chromium } from "@playwright/test";
const state = JSON.parse(
  await readFile("artifacts/b2b-core-v2/preview-state.json", "utf8"),
);
const base = "http://127.0.0.1:9102",
  url = state.url;
const f = await fetch(base + "/demo/config").then((r) => r.json());
assert.equal(f.core_demo, true);
const { token } = await fetch(base + "/auth/user/emailpass", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    email: "demo-admin@example.test",
    password: "DemoAdmin!2026",
  }),
}).then((r) => r.json());
async function api(path, method = "GET", body) {
  const r = await fetch(base + path, {
    method,
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const d = await r.json();
  assert.ok(r.ok, `${path} ${r.status} ${JSON.stringify(d)}`);
  return d;
}
const seeded = JSON.parse(
  await readFile("artifacts/b2b-core-v2/scenarios.json", "utf8"),
);
let fixture;
try {
  fixture = JSON.parse(
    await readFile("artifacts/b2b-guide/visible-fixtures.json", "utf8"),
  );
} catch {}
if (!fixture) {
  const list = (
    await api("/admin/price-lists", "POST", {
      title: "Guide · Company partner prices",
      description: "Native price list targeted at Company groups",
      status: "active",
      type: "override",
      prices: [{ variant_id: f.variant_id, currency_code: "eur", amount: 80 }],
    })
  ).price_list;
  await api(`/admin/b2b/price-lists/${list.id}/audience`, "POST", {
    company_ids: [],
    company_group_ids: [seeded.company_group_id],
    commerce_types: ["b2b"],
  });
  const campaign = (
    await api("/admin/campaigns", "POST", {
      name: "Guide · Business campaign",
      campaign_identifier: "B2B-GUIDE-CAMPAIGN",
      budget: { type: "usage", limit: 100 },
    })
  ).campaign;
  const promotion = (
    await api("/admin/promotions", "POST", {
      code: "GUIDEB2B10",
      type: "standard",
      status: "active",
      is_automatic: false,
      campaign_id: campaign.id,
      application_method: {
        type: "percentage",
        target_type: "items",
        allocation: "across",
        value: 10,
      },
    })
  ).promotion;
  await api(`/admin/b2b/promotions/${promotion.id}/audience`, "POST", {
    company_ids: [],
    company_group_ids: [seeded.company_group_id],
    commerce_types: ["b2b"],
  });
  const draft = (
    await api("/admin/b2b/draft-orders", "POST", {
      company_id: f.company_ids.A,
      region_id: f.region_id,
      sales_channel_id: f.sales_channel_id,
      items: [{ variant_id: f.variant_id, quantity: 3 }],
    })
  ).draft_order;
  assert.equal(Number(draft.items[0].unit_price), 80);
  const orders = (
    await api(`/admin/b2b/orders?company_id=${f.company_ids.A}&limit=10`)
  ).orders;
  assert.ok(orders.length);
  fixture = {
    price_list_id: list.id,
    campaign_id: campaign.id,
    promotion_id: promotion.id,
    draft_id: draft.id,
    order_id: orders.find((o) => o.status !== "canceled")?.id ?? orders[0].id,
  };
  await writeFile(
    "artifacts/b2b-guide/visible-fixtures.json",
    JSON.stringify(fixture, null, 2),
  );
}
const out = "docs/b2b-guide/site/assets/screenshots";
await mkdir(out, { recursive: true });
const browser = await chromium.launch(),
  context = await browser.newContext({
    httpCredentials: { username: state.username, password: state.password },
    viewport: { width: 1440, height: 1080 },
    locale: "en-US",
  }),
  page = await context.newPage();
const errors = [],
  failures = [],
  shots = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("response", (r) => {
  if (r.status() >= 500)
    failures.push({ path: new URL(r.url()).pathname, status: r.status() });
});
async function shot(file, caption, chapters) {
  await page.waitForTimeout(300);
  await page.screenshot({ path: out + "/" + file, fullPage: true });
  shots.push({
    file,
    caption,
    chapters,
    path: new URL(page.url()).pathname,
    capturedAt: new Date().toISOString(),
  });
}
async function admin(path, file, caption, chapters) {
  await page.goto(url + "/app" + path);
  await page.locator("h1,h2").first().waitFor();
  await page.waitForLoadState("networkidle");
  assert.equal(
    await page.getByText("An error occurred", { exact: true }).count(),
    0,
    path,
  );
  await shot(file, caption, chapters);
}
try {
  await page.goto(url + "/app");
  await page
    .getByPlaceholder("Email", { exact: true })
    .fill("demo-admin@example.test");
  await page
    .getByPlaceholder("Password", { exact: true })
    .fill("DemoAdmin!2026");
  await page.getByRole("button", { name: "Continue with Email" }).click();
  await page.waitForURL((u) => !u.pathname.endsWith("/login"));
  await admin(
    "/b2b",
    "01-companies.png",
    "Annuaire des entreprises dans l’Admin",
    ["company", "installer"],
  );
  await admin(
    "/b2b/" + f.company_ids.A,
    "02-company.png",
    "Company A : employés, adresses, commerciaux et commandes partagés",
    ["adresses", "personnes"],
  );
  await admin(
    "/b2b/company-groups/" + seeded.company_group_id,
    "03-company-group.png",
    "Groupe commercial Retail partners : Companies membres",
    ["groupes"],
  );
  await admin(
    "/products/" + f.product_id,
    "04-product.png",
    "Produit et variantes natifs utilisés dans les deux contextes",
    ["produits", "classement"],
  );
  await admin(
    "/inventory",
    "05-inventory.png",
    "Inventaire natif : mêmes articles et stocks en B2B",
    ["stock"],
  );
  await admin(
    "/price-lists/" + fixture.price_list_id,
    "06-price-list.png",
    "Liste de prix native et audience Company",
    ["prix"],
  );
  const audience = page
    .getByRole("heading", { name: "Company audience", exact: true })
    .locator("..");
  await audience.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByText("Purchase context", { exact: true }).waitFor();
  await page
    .getByRole("button", { name: "Cancel", exact: true })
    .last()
    .click();
  await audience.getByRole("button", { name: "Edit", exact: true }).click();
  await page
    .getByPlaceholder("Search companies", { exact: true })
    .fill("Company A");
  await page.waitForLoadState("networkidle");
  await shot(
    "07-price-audience.png",
    "Audience commerciale : Companies, groupes et contexte Business purchases only",
    ["prix", "hybride"],
  );
  await page
    .getByRole("button", { name: "Cancel", exact: true })
    .last()
    .click();
  await admin(
    "/promotions/" + fixture.promotion_id,
    "08-promotion.png",
    "Promotion native ciblée sur les entreprises",
    ["promotions"],
  );
  await admin(
    "/campaigns/" + fixture.campaign_id,
    "09-campaign.png",
    "Campagne native et budget, reliés à une promotion B2B",
    ["campagnes"],
  );
  await admin(
    "/b2b/orders",
    "10-orders.png",
    "Liste B2B avec entreprise et contact ; moteur Order natif",
    ["commandes"],
  );
  await admin(
    "/orders/" + fixture.order_id,
    "11-order.png",
    "Détail natif d’une commande avec provenance Company",
    ["encaissements", "editer", "expedier", "retours"],
  );
  await admin(
    "/draft-orders/" + fixture.draft_id,
    "12-draft.png",
    "Draft Order natif : proposition pour Company A, trois articles à 80 EUR",
    ["proposition", "convertir"],
  );
  await admin(
    "/settings/regions",
    "13-regions.png",
    "Régions et configuration commerciale natives",
    ["taxes", "canaux", "reglages"],
  );
  await page.goto(url);
  await page.waitForFunction(
    () =>
      document.querySelector("#context") &&
      !document.querySelector("#context").disabled,
  );
  await page.locator("#login [name=email]").fill(f.alice.email);
  await page.locator("#login [name=password]").fill(f.alice.password);
  await page.getByRole("button", { name: "Se connecter", exact: true }).click();
  await page.waitForFunction(
    () => !document.querySelector("#context").disabled,
  );
  await page.locator("#context").selectOption(f.company_ids.A);
  await page.waitForFunction(
    () => !document.querySelector("#context").disabled,
  );
  await page.getByRole("button", { name: "Ajouter au panier" }).first().click();
  await page.waitForFunction(
    () => !document.querySelector("#context").disabled,
  );
  await shot(
    "14-company-cart.png",
    "Storefront : Alice achète pour Company A, panier et tarifs de l’entreprise",
    ["paniers", "livraison", "paiement-panier"],
  );
  await page.locator("#context").selectOption("personal");
  await page.waitForFunction(
    () => !document.querySelector("#context").disabled,
  );
  await shot(
    "15-personal.png",
    "Le même Customer conserve un parcours personnel distinct",
    ["identite", "hybride"],
  );
  await page.goto(url + "/guide/reference-api.html");
  await page.locator("h1").waitFor();
  assert.equal(await page.locator("tbody tr").count(), 484);
  await page.locator("#api-search").fill("draft-orders");
  assert.match(await page.locator("#api-count").innerText(), /^21 /);
  await page.locator("#api-scope").selectOption("store");
  assert.match(await page.locator("#api-count").innerText(), /^0 /);
  await page.locator("#api-search").fill("");
  await page.locator("#api-scope").selectOption("");
  await page.goto(url + "/guide/?capture=desktop");
  await page.locator("h1").waitFor();
  await page.waitForFunction(() => scrollY === 0);
  await page.screenshot({ path: "artifacts/b2b-guide/guide-desktop.png" });
  const broken = await page.evaluate(() =>
    [...document.querySelectorAll('a[href^="#"]')]
      .filter((a) => !document.getElementById(a.hash.slice(1)))
      .map((a) => a.hash),
  );
  assert.deepEqual(broken, []);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url + "/guide/?capture=mobile");
  await page.locator("h1").waitFor();
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    390,
  );
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.waitForFunction(() => scrollY === 0);
  await page.waitForTimeout(100);
  await page.screenshot({ path: "artifacts/b2b-guide/guide-mobile.png" });
  assert.deepEqual(errors, []);
  assert.deepEqual(failures, []);
  await writeFile(
    "docs/b2b-guide/screenshots.json",
    JSON.stringify(shots, null, 2) + "\n",
  );
  await writeFile(
    "artifacts/b2b-guide/browser-receipt.json",
    JSON.stringify(
      {
        result: "passed",
        url: url + "/guide/",
        screenshots: shots.length,
        checks: [
          "native Admin login",
          "Company directory/detail/group",
          "native products/inventory",
          "native pricing audience and Purchase context",
          "native promotion/campaign",
          "native Company Order/Draft",
          "Company/personal storefront",
          "guide484rows/search/anchors",
          "390px mobile no overflow",
        ],
        pageErrors: errors,
        failures,
      },
      null,
      2,
    ),
  );
  console.log("PASS guide browser, " + shots.length + " real screenshots");
} finally {
  await browser.close();
}
