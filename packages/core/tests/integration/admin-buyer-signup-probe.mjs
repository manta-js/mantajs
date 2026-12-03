import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

// Standalone isolated probe: merchant creation remains a real shipped UI action.
const [fixturePath, evidencePath, flavor] = process.argv.slice(2);
assert.ok(fixturePath && evidencePath && ["core-native", "core-dashboard"].includes(flavor));
const base = new URL(process.env.SUITE_BASE_URL);
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(base.hostname), "Synthetic loopback environment required");
assert.ok(["http:", "https:"].includes(base.protocol));
assert.equal(base.username + base.password, "");
assert.equal(base.pathname, "/");
const fixture = JSON.parse(readFileSync(fixturePath, "utf8"));
assert.ok(fixture.merchant?.email && fixture.merchant?.password && fixture.company_ids?.A && fixture.publishable_key);
const origin = base.origin;
const runId = `signup-${flavor}-${Date.now()}-${randomBytes(3).toString("hex")}`;
const email = `${runId}@example.test`;
const password = randomBytes(24).toString("base64url");
const companyId = fixture.company_ids.A;
mkdirSync(evidencePath, { recursive: true });
const receipt = { status: "running", run_id: runId, flavor, base: origin, email, company_id: companyId, started_at: new Date().toISOString(), steps: [], observations: {} };
const save = () => writeFileSync(resolve(evidencePath, "BUYER_SIGNUP_PROBE.json"), JSON.stringify(receipt, null, 2));
const { chromium } = createRequire(process.env.SUITE_PLAYWRIGHT_PACKAGE)("@playwright/test");
const browser = await chromium.launch({ executablePath: process.env.SUITE_CHROMIUM, args: ["--no-sandbox"] });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
page.setDefaultTimeout(20000);
const admin = async path => {
  const response = await context.request.get(origin + path);
  assert.equal(response.status(), 200, `Admin verification ${path}`);
  return response.json();
};
// Node fetch has no browser cookie jar. Neither Admin session nor its cookies
// can participate in registration, login or customer authorization below.
const store = async (label, path, method = "GET", body, token) => {
  const response = await fetch(origin + path, {
    method, redirect: "error",
    headers: { "content-type": "application/json", "x-publishable-api-key": fixture.publishable_key, ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  receipt.steps.push({ label, path, method, status: response.status }); save();
  return response;
};
const json200 = async response => { assert.equal(response.status, 200); return response.json(); };
const customerView = customer => ({ id: customer.id, email: customer.email, has_account: customer.has_account });
save();
try {
  await page.goto(origin + "/app/login");
  await page.locator("input[name=email]").fill(fixture.merchant.email);
  await page.locator("input[type=password]").fill(fixture.merchant.password);
  await page.getByRole("button", { name: /continue|log in|sign in/i }).click();
  await page.waitForURL(url => !url.pathname.endsWith("/login"));
  await admin("/admin/users/me");
  await page.goto(`${origin}/app/b2b/companies/${companyId}`);
  await page.getByRole("button", { name: "Create buyer", exact: true }).click();
  await page.locator("#buyer-email").fill(email);
  await page.locator("#buyer-first_name").fill("Signup");
  await page.locator("#buyer-last_name").fill(runId);
  await page.screenshot({ path: resolve(evidencePath, "01-before-create.png"), fullPage: true });
  const createdResponse = page.waitForResponse(response => new URL(response.url()).pathname === `/admin/b2b/companies/${companyId}/buyers/create` && response.request().method() === "POST");
  const dialog = page.locator('[role="dialog"]').last();
  await dialog.getByRole("button", { name: "Create buyer", exact: true }).click();
  const created = await createdResponse;
  receipt.steps.push({ label: "Admin UI create buyer", status: created.status() }); save();
  assert.equal(created.status(), 201);
  const createdBody = await created.json();
  const buyerId = createdBody.buyer.customer_id;
  assert.ok(buyerId);
  receipt.observations.admin_created_customer_id = buyerId;
  await dialog.waitFor({ state: "hidden" });
  await page.reload();
  await page.getByRole("row").filter({ hasText: email }).waitFor();
  const before = (await admin(`/admin/b2b/buyers/${buyerId}?fields=id,email,has_account`)).customer;
  const membersBefore = (await admin(`/admin/b2b/companies/${companyId}/buyers`)).buyers;
  receipt.observations.before = customerView(before);
  receipt.observations.membership_before = membersBefore.filter(b => b.customer_id === buyerId).map(b => ({ id: b.id, customer_id: b.customer_id }));
  save();
  assert.equal(before.id, buyerId);
  assert.equal(before.email, email);
  assert.equal(before.has_account, false);
  assert.equal(receipt.observations.membership_before.length, 1);
  await page.screenshot({ path: resolve(evidencePath, "02-before-signup.png"), fullPage: true });

  const registered = await json200(await store("Register auth identity", "/auth/customer/emailpass/register", "POST", { email, password }));
  assert.ok(registered.token);
  const signup = await json200(await store("Create Store account", "/store/customers", "POST", { email, first_name: "Signup", last_name: runId }, registered.token));
  receipt.observations.signup = customerView(signup.customer); save();
  const authenticated = await json200(await store("Fresh customer login", "/auth/customer/emailpass", "POST", { email, password }));
  assert.ok(authenticated.token);
  const me = await json200(await store("Read current customer", "/store/customers/me", "GET", undefined, authenticated.token));
  const access = await store("Company access with signed-up customer", `/store/b2b/companies/${companyId}`, "GET", undefined, authenticated.token);
  // Both scoped collections retain the native {customers,count,limit} shape.
  // Read only this synthetic email, with a bounded page, across both segments.
  const personal = await admin(`/admin/customers?email=${encodeURIComponent(email)}&limit=100&fields=id,email,has_account`);
  const business = await admin(`/admin/b2b/buyers?q=${encodeURIComponent(email)}&limit=100&fields=id,email,has_account`);
  assert.ok(Array.isArray(personal.customers) && Array.isArray(business.customers));
  assert.ok(personal.count <= 100 && business.count <= 100, "Bounded synthetic identity search must be complete");
  const ownerAfter = (await admin(`/admin/b2b/buyers/${buyerId}?fields=id,email,has_account`)).customer;
  // Include persisted owners observed directly, then prefer current Admin fields
  // over default Store projections when the same identity appears twice.
  const exact = [...new Map([signup.customer, me.customer, ...personal.customers, ...business.customers, ownerAfter]
    .filter(c => c.email === email).map(c => [c.id, c])).values()];
  receipt.observations.segment_counts = { personal: personal.customers.filter(c => c.email === email).length, business: business.customers.filter(c => c.email === email).length };
  receipt.observations.original_owner_after = customerView(ownerAfter);
  const membersAfter = (await admin(`/admin/b2b/companies/${companyId}/buyers`)).buyers;
  receipt.observations.me = customerView(me.customer);
  receipt.observations.customers_after = exact.map(customerView);
  receipt.observations.customer_count = exact.length;
  receipt.observations.membership_after = membersAfter.filter(b => b.customer_id === buyerId || b.customer_id === signup.customer.id).map(b => ({ id: b.id, customer_id: b.customer_id }));
  receipt.observations.company_status = access.status;
  save();
  await page.reload();
  await page.getByRole("row").filter({ hasText: email }).waitFor();
  await page.screenshot({ path: resolve(evidencePath, "03-after-signup.png"), fullPage: true });
  // All nonsecret observations are saved before checking the intended identity
  // handoff, so an ID mismatch cannot hide duplicate or authorization evidence.
  // This diagnostic does not authorize identity linking or email-based claiming.
  assert.equal(signup.customer.id, buyerId, "Diagnostic: Store signup identity differs from the Admin-created guest Buyer");
  assert.equal(me.customer.id, buyerId);
  assert.equal(exact.length, 1, "Signup must not duplicate Customer identity");
  assert.equal(exact[0].has_account, true);
  assert.equal(receipt.observations.membership_after.length, 1);
  assert.equal(receipt.observations.membership_after[0].customer_id, buyerId);
  assert.equal(access.status, 200, "Signed-up buyer must retain Company access");
  receipt.status = "passed";
} catch (error) {
  receipt.status = "failed";
  // Never serialize request bodies, response tokens or synthetic passwords.
  receipt.error = String(error.stack || error).replaceAll(password, "[redacted]");
  await page.screenshot({ path: resolve(evidencePath, "failure.png"), fullPage: true }).catch(() => {});
  process.exitCode = 1;
} finally {
  receipt.finished_at = new Date().toISOString(); save();
  await browser.close();
}
console.log(`${flavor} Buyer signup probe: ${receipt.status}; evidence ${resolve(evidencePath, "BUYER_SIGNUP_PROBE.json")}`);
