/** Component interaction proof with real Medusa UI and controlled HTTP fixtures.
 * This is not a connected backend/storefront acceptance recipe. */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { createRequire } from "node:module";
import { build, stop } from "esbuild";
import { compile } from "@tailwindcss/node";
import { Scanner } from "@tailwindcss/oxide";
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
const compiler = await compile('@import "tailwindcss"; @import "@medusajs/ui-preset/theme.css";', { base: root, onDependency() {} });
const scanner = new Scanner({ sources: [{ base: resolve(root, "src/admin"), pattern: "**/*.{ts,tsx}", negated: false }, { base: resolve(dirname(require.resolve("@medusajs/ui")), "../.."), pattern: "dist/**/*.{js,mjs}", negated: false }, { base: dashboard, pattern: "dist/**/*.mjs", negated: false }] });
const css = await readFile(resolve(dashboard, "dist/app.css"), "utf8") + compiler.build([...new Set([...scanner.scan(), ...scanner.scanFiles([{ content: entry, extension: "tsx" }])])]);
const variant: Variant = { id: "variant_glove", title: "Size M", sku: "GLV-M", product: { id: "product_glove", title: "Work glove", thumbnail: null } };
const lists: SavedList[] = Array.from({ length: 41 }, (_, index) => ({ id: `list_${String(index).padStart(2, "0")}`, title: `Restock ${String(index).padStart(2, "0")}`, scope: index === 39 ? "personal" : "company", company_id: index === 39 ? null : index % 2 ? "company_atlas" : "company_rivage", customer_id: index === 39 ? "customer_1" : null, owner_label: index === 39 ? "Emma Atelier" : index % 2 ? "Atelier Atlas" : "Atelier Rivage", published: false, created_at: "2026-12-13T00:00:00Z", updated_at: "2026-12-13T00:00:00Z", items: [{ id: `item_${index}`, variant_id: variant.id, quantity: 2, variant }] }));
const personalOwners = [
  ...Array.from({ length: 21 }, (_, index) => ({ id: `customer_alpha_${index}`, first_name: `Alpha ${String(index).padStart(2, "0")}`, last_name: "Directory", email: `alpha${index}@example.test` })),
  { id: "customer_1", first_name: "Emma", last_name: "Atelier", email: "emma-buyer@example.test" },
  { id: "customer_b2c", first_name: "Zoé", last_name: "Customer", email: "zoe-personal@example.test" },
];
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
    if (/^\/(?:Inter|Roboto)[a-zA-Z0-9._-]+\.ttf$/.test(url.pathname)) { res.end(await readFile(resolve(dashboard, "dist", url.pathname.slice(1)))); return; }
    if (!url.pathname.startsWith("/admin/")) { res.writeHead(200, { "content-type": "text/html" }); res.end('<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/admin.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>'); return; }
    if (req.method === "GET") queries.push(url.pathname + url.search);
    let body: Record<string, unknown> = {};
    if (req.method !== "GET") { const chunks: Buffer[] = []; for await (const chunk of req) chunks.push(Buffer.from(chunk)); body = JSON.parse(Buffer.concat(chunks).toString() || "{}"); mutations.push({ path: url.pathname, method: req.method!, body }); }
    if (url.pathname === "/admin/lists/settings") { if (req.method === "POST") Object.assign(settings, body); json({ settings }); return; }
    if (url.pathname === "/admin/customers") { const rows = personalOwners.filter(owner => owner.id !== "customer_1" && [owner.first_name, owner.last_name, owner.email].join(" ").toLowerCase().includes((url.searchParams.get("q") || "").toLowerCase())); json({ customers: rows, count: rows.length }); return; }
    if (url.pathname === "/admin/lists/personal-owners") { const rows = personalOwners.filter(owner => [owner.first_name, owner.last_name, owner.email].join(" ").toLowerCase().includes((url.searchParams.get("q") || "").toLowerCase())).map(({ id, first_name, last_name }) => ({ id, first_name, last_name })); const offset = Number(url.searchParams.get("offset") || 0); json({ customers: rows.slice(offset, offset + 20), count: rows.length, limit: 20, offset }); return; }
    if (url.pathname.startsWith("/admin/lists/personal-owners/")) { const owner = personalOwners.find(owner => owner.id === url.pathname.split("/").at(-1)); if (!owner) { json({ message: "Owner not found" }, 404); return; } json({ customer: { id: owner.id, first_name: owner.first_name, last_name: owner.last_name } }); return; }
    if (url.pathname === "/admin/b2b/companies") { json({ companies: [{ id: "company_rivage", name: "Atelier Rivage" }], count: 1 }); return; }
    if (url.pathname === "/admin/b2b/companies/company_rivage") { json({ company: { id: "company_rivage", name: "Atelier Rivage" } }); return; }
    if (url.pathname === "/admin/customers/customer_1") { json({ message: "Native B2C directory does not include this Buyer" }, 404); return; }
    if (url.pathname === "/admin/product-variants") { json({ variants: [variant], count: 1 }); return; }
    if (url.pathname === "/admin/lists") {
      if (req.method === "POST") { const created = { ...lists[0], ...body, id: "list_created", owner_label: body.scope === "template" ? null : "Emma Atelier", items: [] } as SavedList; lists.push(created); json({ list: created }, 201); return; }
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
const errors: string[] = []; page.on("pageerror", error => errors.push(error.stack || error.message)); page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
try {
  await page.goto(`${origin}/lists?scope=personal`);
  await page.getByText("Restock 39", { exact: true }).waitFor();
  await page.waitForFunction(() => getComputedStyle(document.querySelector('[role="group"]')!.parentElement!).display === "flex");
  assert.equal(await page.locator("tbody tr").count(), 1);
  await page.getByRole("button", { name: "Add filter", exact: true }).click();
  await page.getByRole("menuitem", { name: "Customer", exact: true }).click();
  await page.getByRole("combobox", { name: "Customer", exact: true }).fill("Emma");
  await page.getByRole("option", { name: "Emma Atelier", exact: true }).click();
  await page.waitForURL(/customer_id=customer_1/); await page.keyboard.press("Escape");
  assert.ok(queries.some(query => query.startsWith("/admin/lists/personal-owners?") && query.includes("q=Emma") && query.includes("limit=20")));
  assert.equal(queries.some(query => query.startsWith("/admin/customers")), false);
  checks.push("Buyer personal owner is found by the Lists directory while the native Customer directory stays B2C");
  const response = page.waitForResponse(response => new URL(response.url()).pathname === "/admin/lists" && !new URL(response.url()).searchParams.has("scope") && !new URL(response.url()).searchParams.has("customer_id"), { timeout: 10000 });
  const [actual] = await Promise.all([response, page.getByRole("button", { name: "Clear all", exact: true }).click()]);
  assert.equal((await actual.json()).count, 41);
  await page.getByText("Restock 00", { exact: true }).waitFor();
  assert.equal(await page.locator("tbody tr").count(), 20);
  assert.equal(new URL(page.url()).searchParams.has("scope"), false);
  assert.equal(new URL(page.url()).searchParams.has("customer_id"), false);
  checks.push("Clear all removes personal scope and Customer then renders the unfiltered twenty-row directory");
  await page.getByRole("button", { name: "Add filter", exact: true }).click();
  assert.equal(await page.getByRole("menuitem", { name: "Customer", exact: true }).getAttribute("aria-disabled"), "true");
  assert.notEqual(await page.getByRole("menuitem", { name: "Company", exact: true }).getAttribute("aria-disabled"), "true");
  await page.keyboard.press("Escape"); await page.getByRole("menu", { name: "Add filter", exact: true }).waitFor({ state: "hidden" });
  checks.push("Customer is natively disabled after clearing personal scope while Company remains available");
  await page.screenshot({ path: resolve(proof, "LISTS_CUSTOMER_CLEAR_STABLE.png"), fullPage: true });

  await page.goto(`${origin}/lists?scope=personal&customer_id=customer_1&q=absent`); await page.getByText("No matching lists", { exact: true }).waitFor(); await page.getByRole("button", { name: "Selected customer", exact: true }).click(); await page.getByRole("option", { name: "Emma Atelier", exact: true }).waitFor(); await page.keyboard.press("Escape"); await page.keyboard.press("Escape"); await page.getByRole("button", { name: "Emma Atelier", exact: true }).waitFor();
  assert.ok(queries.includes("/admin/lists/personal-owners/customer_1"));
  checks.push("legitimate existing Buyer owner is hydrated through the same minimal Lists directory");
  await page.goto(`${origin}/lists`); await page.getByRole("button", { name: "Create list", exact: true }).click(); const drawer = page.getByRole("dialog");
  await drawer.getByLabel("Title", { exact: true }).fill("Personal restock Buyer"); await drawer.getByRole("combobox").first().click(); await page.getByRole("option", { name: "Personal list", exact: true }).click();
  const ownerInput = drawer.getByRole("combobox", { name: "Customer", exact: true }); await ownerInput.click();
  await page.getByRole("option", { name: "Alpha 00 Directory", exact: true }).waitFor(); await page.getByRole("listbox").evaluate(node => { node.scrollTop = node.scrollHeight; }); await page.getByRole("option", { name: "Zoé Customer", exact: true }).waitFor();
  assert.ok(queries.some(query => query.startsWith("/admin/lists/personal-owners?") && query.includes("offset=20") && query.includes("limit=20")));
  await ownerInput.fill("emma-buyer@example.test"); await page.getByRole("option", { name: "Emma Atelier", exact: true }).waitFor(); assert.equal(await page.getByRole("option", { name: /emma-buyer@example/ }).count(), 0); await page.getByRole("option", { name: "Emma Atelier", exact: true }).click();
  await drawer.getByRole("button", { name: "Save", exact: true }).click(); await page.waitForURL(/list_created/); assert.equal(mutations.at(-1)?.body.customer_id, "customer_1");
  checks.push("creation shares native paginated lookup, searches an email without displaying it and saves the Buyer Customer ID");
  await page.goto(`${origin}/lists`); await page.getByRole("button", { name: "Create list", exact: true }).click(); await drawer.getByRole("combobox").first().click(); await page.getByRole("option", { name: "Personal list", exact: true }).click(); await drawer.getByRole("combobox", { name: "Customer", exact: true }).fill("Zoé"); await page.getByRole("option", { name: "Zoé Customer", exact: true }).click(); await drawer.getByRole("button", { name: "Cancel", exact: true }).click();
  checks.push("B2C Customer remains selectable in the same personal-owner creation field");
  assert.deepEqual(errors, []);
  await writeFile(resolve(proof, "BROWSER_RESULT.json"), JSON.stringify({ status: "passed", browser_version: browser.version(), checks, mutations, queries, fixture: "real Medusa UI components and HTTP fixtures; no connected backend acceptance", page_errors: errors }, null, 2));
} catch (error) {
  await page.screenshot({ path: resolve(proof, "BROWSER_FAILURE.png"), fullPage: true }).catch(() => undefined);
  await writeFile(resolve(proof, "BROWSER_FAILURE.html"), await page.content());
  await writeFile(resolve(proof, "BROWSER_FAILURE.aria.txt"), await page.locator("body").ariaSnapshot());
  await writeFile(resolve(proof, "BROWSER_FAILURE.url.txt"), page.url());
  await writeFile(resolve(proof, "BROWSER_RESULT.json"), JSON.stringify({ status: "failed", browser_version: browser.version(), checks, mutations, queries, fixture: "real Medusa UI components and HTTP fixtures; no connected backend acceptance", page_errors: errors, error: String(error) }, null, 2));
  throw error;
} finally { await browser.close(); await new Promise<void>(resolve => server.close(() => resolve())); }
