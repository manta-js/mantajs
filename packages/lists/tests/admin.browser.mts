/** Component interaction proof with real Medusa UI and controlled HTTP fixtures.
 * This is not a connected backend/storefront acceptance recipe. */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { createRequire } from "node:module";
import { build, stop } from "esbuild";
import { chromium } from "playwright";
import type { SavedList, Variant } from "../src/admin/lib/client";

assert.ok(process.env.LISTS_CHROMIUM, "Supply the isolated Chromium executable");
assert.ok(process.env.LISTS_UI_PROOF_DIR, "Supply the proof output directory");
const proof = process.env.LISTS_UI_PROOF_DIR;
await mkdir(proof, { recursive: true });
const root = resolve(import.meta.dirname, "..");
const require = createRequire(import.meta.url);
const dashboard = dirname(require.resolve("@medusajs/dashboard/package.json"));
const entry = `import React from "react"; import {createRoot} from "react-dom/client"; import {BrowserRouter,Routes,Route,Navigate} from "react-router-dom"; import {PermissionsProvider} from "@medusajs/dashboard/hooks"; import {TooltipProvider,Toaster} from "@medusajs/ui"; import i18next from "i18next"; import {initReactI18next} from "react-i18next"; import Lists from ${JSON.stringify(resolve(root, "src/admin/routes/lists/page.tsx"))}; import Detail from ${JSON.stringify(resolve(root, "src/admin/routes/lists/[id]/page.tsx"))}; import Settings from ${JSON.stringify(resolve(root, "src/admin/routes/settings/lists/page.tsx"))}; i18next.use(initReactI18next).init({lng:new URLSearchParams(location.search).get("lang")||"en",fallbackLng:"en",resources:{},interpolation:{escapeValue:false}}).then(()=>createRoot(document.getElementById("root")).render(<BrowserRouter><PermissionsProvider policy={{permissions:new URLSearchParams(location.search).get("mode")==="reader"?["store:read"]:new URLSearchParams(location.search).get("mode")==="none"?[]:["store:read","store:update"]}}><TooltipProvider><main className="mx-auto max-w-6xl p-8"><Routes><Route path="/lists" element={<Lists/>}/><Route path="/lists/:id" element={<Detail/>}/><Route path="/settings/lists" element={<Settings/>}/><Route path="*" element={<Navigate to="/lists"/>}/></Routes></main><Toaster/></TooltipProvider></PermissionsProvider></BrowserRouter>));`;
const bundle = await build({ stdin: { contents: entry, loader: "tsx", resolveDir: root }, bundle: true, write: false, format: "iife", platform: "browser", jsx: "automatic", define: { __BACKEND_URL__: '"/"', __AUTH_TYPE__: '"session"', __JWT_TOKEN_STORAGE_KEY__: '"medusa_auth_token"', __BASE__: '"/"' } });
stop();
const javascript = bundle.outputFiles[0].text;
const css = await readFile(resolve(dashboard, "dist/app.css"));
const variant: Variant = { id: "variant_glove", title: "Size M", sku: "GLV-M", product: { id: "product_glove", title: "Work glove", thumbnail: null } };
const lists: SavedList[] = Array.from({ length: 41 }, (_, index) => ({ id: `list_${String(index).padStart(2, "0")}`, title: `Restock ${String(index).padStart(2, "0")}`, scope: index === 39 ? "personal" : "company", company_id: index === 39 ? null : index % 2 ? "company_atlas" : "company_rivage", customer_id: index === 39 ? "customer_1" : null, owner_label: index === 39 ? "Camille Martin" : index % 2 ? "Atelier Atlas" : "Atelier Rivage", published: false, created_at: "2026-12-13T00:00:00Z", updated_at: "2026-12-13T00:00:00Z", items: [{ id: `item_${index}`, variant_id: variant.id, quantity: 2, variant }] }));
const settings = { enabled: true, personal_enabled: true, company_enabled: true, templates_enabled: true };
const mutations: { path: string; method: string; body: Record<string, unknown> }[] = [];
const checks: string[] = [];
const queries: string[] = [];
const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  const json = (value: unknown, status = 200) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(value)); };
  try {
    if (url.pathname === "/app.js") { res.writeHead(200, { "content-type": "text/javascript; charset=utf-8" }); res.end(javascript); return; }
    if (url.pathname === "/admin.css") { res.writeHead(200, { "content-type": "text/css" }); res.end(css); return; }
    if (!url.pathname.startsWith("/admin/")) { res.writeHead(200, { "content-type": "text/html" }); res.end('<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/admin.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>'); return; }
    if (req.method === "GET") queries.push(url.pathname + url.search);
    let body: Record<string, unknown> = {};
    if (req.method !== "GET") { const chunks: Buffer[] = []; for await (const chunk of req) chunks.push(Buffer.from(chunk)); body = JSON.parse(Buffer.concat(chunks).toString() || "{}"); mutations.push({ path: url.pathname, method: req.method!, body }); }
    if (url.pathname === "/admin/lists/settings") { if (req.method === "POST") Object.assign(settings, body); json({ settings }); return; }
    if (url.pathname === "/admin/lists/personal-owners") { json({ customers: [{ id: "customer_1", first_name: "Camille", last_name: "Martin", email: "camille@example.test" }], count: 1 }); return; }
    if (url.pathname === "/admin/customers") { json({ customers: [{ id: "customer_1", first_name: "Camille", last_name: "Martin", email: "camille@example.test" }], count: 1 }); return; }
    if (url.pathname === "/admin/b2b/companies") { json({ companies: [{ id: "company_rivage", name: "Atelier Rivage" }], count: 1 }); return; }
    if (url.pathname === "/admin/b2b/companies/company_rivage") { json({ company: { id: "company_rivage", name: "Atelier Rivage" } }); return; }
    if (url.pathname === "/admin/lists/personal-owners/customer_1") { json({ customer: { id: "customer_1", first_name: "Camille", last_name: "Martin" } }); return; }
    if (url.pathname === "/admin/customers/customer_1") { json({ customer: { id: "customer_1", first_name: "Camille", last_name: "Martin" } }); return; }
    if (url.pathname === "/admin/product-variants") { json({ variants: [variant], count: 1 }); return; }
    if (url.pathname === "/admin/lists") {
      if (req.method === "POST") { const created = { ...lists[0], ...body, id: "list_created", owner_label: body.scope === "template" ? null : "Camille Martin", items: [] } as SavedList; lists.push(created); json({ list: created }, 201); return; }
      let rows = lists.filter(list => (!url.searchParams.get("q") || list.title.toLowerCase().includes(url.searchParams.get("q")!.toLowerCase())) && (!url.searchParams.get("company_id") || list.company_id === url.searchParams.get("company_id")) && (!url.searchParams.get("customer_id") || list.customer_id === url.searchParams.get("customer_id")) && (!url.searchParams.get("scope") || list.scope === url.searchParams.get("scope")) && (!url.searchParams.get("published") || list.published === (url.searchParams.get("published") === "true")));
      if (url.searchParams.get("order") === "title") rows = [...rows].sort((a, b) => a.title.localeCompare(b.title));
      const offset = Number(url.searchParams.get("offset") || 0); json({ lists: rows.slice(offset, offset + 20), count: rows.length, offset, limit: 20 }); return;
    }
    const path = /^\/admin\/lists\/([^/]+)(?:\/items(?:\/([^/]+))?)?$/.exec(url.pathname);
    if (path) {
      const list = lists.find(list => list.id === path[1]);
      if (!list) { json({ message: "List not found" }, 404); return; }
      if (url.pathname.includes("/items")) {
        if (path[2]) { const item = list.items.find(item => item.id === path[2]); if (!item) { json({ message: "Item not found" }, 404); return; } if (req.method === "DELETE") list.items = list.items.filter(item => item.id !== path[2]); else item.quantity = Number(body.quantity); json({ item }); return; }
        const item = { id: "item_added", variant_id: String(body.variant_id), quantity: Number(body.quantity), variant }; list.items.push(item); json({ item }, 201); return;
      }
      if (req.method === "DELETE") { lists.splice(lists.indexOf(list), 1); json({ id: list.id, deleted: true }); return; }
      if (req.method === "POST") Object.assign(list, body);
      json({ list }); return;
    }
    json({ message: "Unknown fixture route" }, 404);
  } catch (error) { json({ message: String(error) }, 500); }
});
await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
const address = server.address(); assert.ok(address && typeof address !== "string");
const origin = `http://127.0.0.1:${address.port}`;
const browser = await chromium.launch({ executablePath: process.env.LISTS_CHROMIUM, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
try {
  await page.goto(`${origin}/lists?mode=reader`);
  await page.getByText("Restock 00", { exact: true }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Create list", exact: true }).count(), 0);
  await page.goto(`${origin}/lists?mode=none`);
  await page.waitForFunction(() => document.getElementById("root")?.childElementCount);
  assert.equal(await page.getByRole("heading", { name: "Lists", exact: true }).count(), 0);
  checks.push("native permissions hide updates for readers and hide the list page without read permission");
  await page.goto(`${origin}/lists`);
  await page.getByText("Restock 00", { exact: true }).waitFor();
  assert.equal(await page.locator("tbody tr").count(), 20);
  assert.equal(await page.locator('tbody a[href*="/b2b/companies/"],tbody a[href*="/customers/"]').count(), 0);
  assert.equal(await page.locator('tbody a[href="/lists/list_00"]').count(), 1);
  checks.push("native table has20rows and plain Company names, with primary list links");
  assert.equal(await page.getByRole("button", { name: "Add filter", exact: true }).count(), 1); checks.push("visible Add filter button matches the native Orders toolbar");
  await page.getByRole("button", { name: /next/i }).click();
  await page.getByText("Restock 20", { exact: true }).waitFor();
  assert.ok(page.url().includes("offset=20")); checks.push("native next page updates URL and receives the next20rows");
  await page.getByPlaceholder("Search title or list ID").fill("Restock 40");
  await page.getByText("Restock 40", { exact: true }).waitFor();
  await page.waitForFunction(() => document.querySelectorAll("tbody tr").length === 1);
  assert.ok(!page.url().includes("offset=20"));
  await page.locator("tbody tr").click();
  await page.waitForURL(/\/lists\/list_40$/);
  await page.getByText("Work glove", { exact: true }).waitFor(); checks.push("native row navigation opens the list with actual product/SKU/quantity data");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const drawer = page.getByRole("dialog");
  await drawer.getByLabel("Title", { exact: true }).fill("Edited restock");
  await drawer.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("heading", { name: "Edited restock", exact: true }).waitFor(); checks.push("native drawer persists list title and refreshes the detail");
  await page.locator('tbody button[aria-haspopup="menu"]').click();
  await page.getByRole("menuitem", { name: "Edit quantity", exact: true }).click();
  await drawer.getByLabel("Quantity", { exact: true }).fill("8");
  await drawer.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForFunction(() => document.querySelector("tbody")?.textContent?.includes("8"));
  assert.equal(lists.find(list => list.id === "list_40")?.items[0].quantity, 8); checks.push("native item actions edit a persisted quantity");
  await page.goto(`${origin}/lists?offset=20`);
  await page.getByText("Restock 20", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Add filter", exact: true }).click();
  await page.getByRole("menuitem", { name: "Company", exact: true }).click();
  await page.getByRole("combobox", { name: "Company", exact: true }).fill("Rivage");
  await page.getByRole("option", { name: "Atelier Rivage", exact: true }).click();
  await page.waitForURL(/company_id=company_rivage/);
  assert.equal(new URL(page.url()).searchParams.has("offset"), false);
  await page.getByRole("button", { name: "Add filter", exact: true }).click();
  assert.equal(await page.getByRole("menuitem", { name: "Company", exact: true }).count(), 0);
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("tbody")?.textContent?.includes("Atelier Atlas"));
  assert.ok(queries.some(query => query.startsWith("/admin/b2b/companies?") && query.includes("limit=20") && query.includes("q=Rivage")));
  await page.getByRole("button", { name: "Clear all", exact: true }).click();
  await page.getByText("Atelier Atlas", { exact: true }).first().waitFor();
  checks.push("native Add filter searches Company options in twenty-row pages and filters by selected Company ID");
  await page.goto(`${origin}/lists?scope=personal`);
  await page.getByText("Restock 39", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Add filter", exact: true }).click();
  await page.getByRole("menuitem", { name: "Customer", exact: true }).click();
  await page.getByRole("combobox", { name: "Customer", exact: true }).fill("Camille");
  await page.getByRole("option", { name: "Camille Martin", exact: true }).click();
  await page.waitForURL(/customer_id=customer_1/);
  assert.equal(await page.locator('tbody a[href*="/customers/"]').count(), 0);
  checks.push("personal scope offers the native Customer filter and keeps the owner name in plain text");
  await page.goto(`${origin}/lists`);
  await page.getByRole("button", { name: "Create list", exact: true }).click();
  await drawer.getByLabel("Title", { exact: true }).fill("Seasonal template");
  await drawer.getByLabel("Publish template", { exact: true }).click();
  await drawer.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForURL(/\/lists\/list_created$/);
  await page.getByText("Published", { exact: true }).waitFor();
  assert.equal(lists.find(list => list.id === "list_created")?.published, true); checks.push("merchant can create and publish a template through native form controls");
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete", exact: true }).click();
  await page.waitForURL(/\/lists$/);
  assert.equal(lists.some(list => list.id === "list_created"), false); checks.push("native deletion prompt deletes the selected list and returns to the directory");
  await page.goto(`${origin}/settings/lists`);
  await page.locator("#enabled").waitFor();
  await page.waitForFunction(() => !document.querySelector<HTMLButtonElement>("#enabled")?.disabled);
  await page.locator("#company_enabled").click();
  await page.waitForFunction(() => document.querySelector("#company_enabled")?.getAttribute("data-state") === "unchecked");
  assert.equal(settings.company_enabled, false); assert.equal(settings.personal_enabled, true);
  await page.waitForFunction(() => !document.querySelector<HTMLButtonElement>("#enabled")?.disabled);
  await page.locator("#enabled").click();
  await page.getByText("Lists are currently unavailable to customers. The individual feature settings below are retained.").waitFor();
  assert.equal(settings.company_enabled, false); assert.equal(settings.templates_enabled, true); checks.push("independent native settings retain disabled usage flags and saved lists");
  await page.goto(`${origin}/lists?lang=fr`);
  await page.getByRole("button", { name: "Créer une liste", exact: true }).waitFor();
  await page.getByPlaceholder("Rechercher une liste").waitFor();
  await page.getByText("Atelier Rivage", { exact: true }).first().waitFor();
  assert.equal(await page.locator('tbody a[href*="/b2b/companies/"],tbody a[href*="/customers/"]').count(), 0);
  await page.getByRole("button", { name: "Ajouter un filtre", exact: true }).waitFor();await page.screenshot({ path: resolve(proof, "LISTS_FR.png"), fullPage: true }); checks.push("native French locale translates plugin controls without translating merchant content");
  assert.deepEqual(errors, []);
  await writeFile(resolve(proof, "BROWSER_RESULT.json"), JSON.stringify({ status: "passed", browser_version: browser.version(), checks, mutations, queries, fixture: "real Medusa UI components and HTTP fixtures; no connected backend acceptance", page_errors: errors }, null, 2));
} catch (error) {
  await page.screenshot({ path: resolve(proof, "BROWSER_FAILURE.png"), fullPage: true }).catch(() => undefined);
  await writeFile(resolve(proof, "BROWSER_FAILURE.html"), await page.content());
  await writeFile(resolve(proof, "BROWSER_RESULT.json"), JSON.stringify({ status: "failed", browser_version: browser.version(), checks, mutations, queries, fixture: "real Medusa UI components and HTTP fixtures; no connected backend acceptance", page_errors: errors, error: String(error) }, null, 2));
  throw error;
} finally { await browser.close(); await new Promise<void>(resolve => server.close(() => resolve())); }
