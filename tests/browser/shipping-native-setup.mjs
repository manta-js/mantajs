import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "@playwright/test";

const base = "http://127.0.0.1:9101";
const fixture = await (await fetch(base + "/demo/config")).json();
let token;
async function api(path, body, method = body ? "POST" : "GET") {
  const response = await fetch(base + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => null);
  assert.ok(
    response.ok,
    `${path}: ${response.status} ${JSON.stringify(data).slice(0, 500)}`,
  );
  return data;
}
token = (
  await api("/auth/user/emailpass", {
    email: "demo-admin@example.test",
    password: "DemoAdmin!2026",
  })
).token;
const { shipping_option: existing } = await api(
  `/admin/shipping-options/${fixture.proposition_demo.weight_shipping_option_id}?fields=${encodeURIComponent("+service_zone_id,+shipping_profile_id")}`,
);
const { stock_locations } = await api(
  "/admin/stock-locations?limit=100&fields=id,name,*fulfillment_sets,*fulfillment_sets.service_zones",
);
const location = stock_locations.find((l) =>
  l.fulfillment_sets?.some((s) =>
    s.service_zones?.some((z) => z.id === existing.service_zone_id),
  ),
);
assert.ok(location, "Demo stock location exposes the native service zone");
const set = location.fulfillment_sets.find((s) =>
  s.service_zones.some((z) => z.id === existing.service_zone_id),
);
const { shipping_profiles } = await api("/admin/shipping-profiles?limit=100");
const profile = shipping_profiles.find(
  (p) => p.id === existing.shipping_profile_id,
);
const { shipping_option_types } = await api(
  "/admin/shipping-option-types?limit=100",
);
assert.ok(profile && shipping_option_types.length);

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1440, height: 1100 },
});
const page = await context.newPage();
page.setDefaultTimeout(20000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const stamp = Date.now().toString(36);
const name = `Browser native tariff ${stamp}`;
let card;
let option;
await mkdir("artifacts/browser", { recursive: true });
const ready = () =>
  page.locator('[aria-label="Loading"]').waitFor({ state: "detached" });
async function submit(button, path) {
  const pending = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === path && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: button, exact: true }).click();
  const response = await pending;
  const data = await response.json();
  assert.ok(
    response.ok(),
    `${path}: ${response.status()} ${JSON.stringify(data)}`,
  );
  return data;
}
try {
  await page.goto(base + "/app");
  await page
    .getByPlaceholder("Email", { exact: true })
    .fill("demo-admin@example.test");
  await page
    .getByPlaceholder("Password", { exact: true })
    .fill("DemoAdmin!2026");
  await page
    .getByRole("button", { name: "Continue with Email", exact: true })
    .click();
  await page.waitForURL((u) => !u.pathname.endsWith("/login"));
  await page.goto(base + "/app/settings/weight-shipping");
  await page
    .getByRole("heading", { name: "Weight shipping", exact: true })
    .waitFor();
  await ready();
  await page.getByLabel("Rate card name", { exact: true }).fill(name);
  card = (await submit("Create rate card", "/admin/weight-shipping/rate-cards"))
    .rate_card;
  await ready();
  await submit(
    "Publish and activate",
    `/admin/weight-shipping/rate-cards/${card.id}/publish`,
  );
  await ready();
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    ),
    false,
    "Settings remain usable on mobile",
  );
  await page.screenshot({
    path: "artifacts/browser/shipping-settings-mobile.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 1100 });

  // This is the actual native create form; no handwritten rate_card_id field.
  await page.goto(
    `${base}/app/settings/locations/${location.id}/fulfillment-set/${set.id}/service-zone/${existing.service_zone_id}/shipping-option/create`,
  );
  await page.getByRole("radio", { name: /Calculated/ }).click();
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel("Shipping profile", { exact: true }).click();
  await page.getByRole("option", { name: profile.name, exact: true }).click();
  await page.getByLabel("Shipping option type", { exact: true }).click();
  // Native types may share a label (each HTTP setup run creates a Standard
  // type). Any matching Standard type is valid; the grid binding is asserted
  // separately on the saved option and selected by its unique name below.
  await page
    .getByRole("option", { name: shipping_option_types[0].label, exact: true })
    .first()
    .click();
  await page.getByLabel("Fulfillment provider", { exact: true }).click();
  await page.getByRole("option", { name: "Weight", exact: true }).click();
  // Native 2.22.1 places Form.Control's id on Select.Root, not its trigger.
  // Scope the actual combobox to its labelled Form.Item instead of relying on
  // a broken label-for association in the upstream form.
  await page
    .locator("label")
    .filter({ hasText: /^Fulfillment option$/ })
    .locator("../..")
    .getByRole("combobox")
    .click();
  await page.getByRole("option", { name, exact: true }).click();
  await page.screenshot({
    path: "artifacts/browser/shipping-native-option.png",
    fullPage: true,
  });
  option = (await submit("Save", "/admin/shipping-options")).shipping_option;
  assert.equal(option.price_type, "calculated");
  assert.equal(option.type.label, shipping_option_types[0].label);
  assert.equal(option.provider_id, "weight-shipping_weight");
  assert.equal(
    option.data.rate_card_id,
    card.id,
    "Native Admin saved the selected provider's grid binding",
  );
  assert.equal(option.data.version_id, undefined);
  assert.deepEqual(errors, []);
  console.log(
    "PASS native Admin: settings create/publish grid, mobile layout, provider calculated option select/save without seed or custom data field.",
  );
} catch (error) {
  await page
    .screenshot({
      path: "artifacts/browser/shipping-native-failure.png",
      fullPage: true,
    })
    .catch(() => {});
  throw error;
} finally {
  if (option)
    await api(`/admin/shipping-options/${option.id}`, undefined, "DELETE");
  if (card)
    await api(
      `/admin/weight-shipping/rate-cards/${card.id}`,
      undefined,
      "DELETE",
    );
  await browser.close();
}
