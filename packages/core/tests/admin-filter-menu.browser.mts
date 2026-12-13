/** Public native UI interaction contract; no backend or financial acceptance. */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { createRequire } from "node:module";
import { build, stop } from "esbuild";
import { chromium } from "playwright";

assert.ok(process.env.CORE_FILTER_CHROMIUM);
assert.ok(process.env.CORE_FILTER_PROOF_DIR);
const proof = process.env.CORE_FILTER_PROOF_DIR;
await mkdir(proof, { recursive: true });
const require = createRequire(import.meta.url);
const dashboard = dirname(require.resolve("@medusajs/dashboard/package.json"));
const entry = `import React from "react";import{createRoot}from"react-dom/client";import{Button,DataTable,TooltipProvider,useDataTable}from"@medusajs/ui";import{NativeTableFilterMenu}from"@mantajs/core/admin-filter-menu";
const filters=[{id:"selection",label:"Selection",type:"select",options:[{label:"One",value:"one"}]},{id:"tags",label:"Tags",type:"multiselect",options:[{label:"One",value:"one"}]},{id:"name",label:"Name",type:"string"},{id:"amount",label:"Amount",type:"number"},{id:"date",label:"Date",type:"date"},{id:"scope",label:"Scope",type:"radio",options:[{label:"Company",value:"company"}]},{id:"company",label:"Company",type:"custom",render:({value,onChange})=><Button onClick={()=>onChange("company_selected")}>{value||"Choose company"}</Button>}];
function App(){const loading=new URLSearchParams(location.search).has("loading");const all=new URLSearchParams(location.search).has("all");const[state,setState]=React.useState(all?{company:"company_selected"}:{});const table=useDataTable({data:loading?[]:[{id:"row_native"}],columns:[{accessorKey:"id",header:"Reference"}],rowCount:1,filters:all?filters.filter(filter=>filter.id==="company"):filters,isLoading:loading,filtering:{state,onFilteringChange:setState}});return <TooltipProvider><DataTable instance={table}><DataTable.Toolbar><NativeTableFilterMenu instance={table} label="Add filter"/></DataTable.Toolbar><DataTable.Table/></DataTable><output data-testid="applied-filters">{JSON.stringify(state)}</output></TooltipProvider>}
createRoot(document.getElementById("root")).render(<App/>);`;
const bundle = await build({ stdin: { contents: entry, loader: "tsx", resolveDir: resolve(import.meta.dirname, "..") }, bundle: true, write: false, format: "iife", platform: "browser", jsx: "automatic" });
stop();
const css = await readFile(resolve(dashboard, "dist/app.css"));
const server = createServer((request, response) => {
  const pathname = new URL(request.url ?? "/", "http://localhost").pathname;
  if (pathname === "/app.js") { response.writeHead(200, { "content-type": "text/javascript" }); response.end(bundle.outputFiles[0].text); }
  else if (pathname === "/app.css") { response.writeHead(200, { "content-type": "text/css" }); response.end(css); }
  else { response.writeHead(200, { "content-type": "text/html" }); response.end('<!doctype html><link rel="stylesheet" href="/app.css"><div id="root"></div><script src="/app.js"></script>'); }
});
await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
const address = server.address(); assert.ok(address && typeof address !== "string");
const origin = `http://127.0.0.1:${address.port}`;
const browser = await chromium.launch({ executablePath: process.env.CORE_FILTER_CHROMIUM, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors: string[] = []; const checks: string[] = [];
page.on("pageerror", error => errors.push(error.message));
try {
  await page.goto(origin);
  const button = page.getByRole("button", { name: "Add filter", exact: true });
  const applied = page.getByTestId("applied-filters");
  await button.waitFor();
  for (const [label, id, initial] of [["Selection", "selection", []], ["Tags", "tags", []], ["Name", "name", ""], ["Amount", "amount", null], ["Date", "date", null], ["Scope", "scope", null], ["Company", "company", null]] as const) {
    await page.goto(origin); await button.waitFor();
    await button.click();
    await page.getByRole("menuitem", { name: label, exact: true }).click();
    await page.waitForFunction(({ id }) => Object.hasOwn(JSON.parse(document.querySelector('[data-testid="applied-filters"]')?.textContent || "{}"), id), { id });
    assert.deepEqual(JSON.parse(await applied.innerText()), { [id]: initial });
  }
  checks.push("native table instance receives all seven public filter defaults before an empty editor can be cancelled");
  await page.getByRole("button", { name: "Choose company", exact: true }).click();
  await page.waitForFunction(() => document.querySelector('[data-testid="applied-filters"]')?.textContent?.includes("company_selected"));
  assert.deepEqual(JSON.parse(await applied.innerText()), { company: "company_selected" });
  await page.getByRole("button", { name: "company_selected", exact: true }).waitFor();
  await page.keyboard.press("Escape"); await button.click();
  assert.equal(await page.getByRole("menuitem", { name: "Company", exact: true }).count(), 0);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Clear all", exact: true }).click();
  await page.waitForFunction(() => document.querySelector('[data-testid="applied-filters"]')?.textContent === "{}");
  await button.click(); await page.getByRole("menuitem", { name: "Company", exact: true }).waitFor(); await page.keyboard.press("Escape");
  checks.push("native custom filter renderer still updates the same controlled instance");
  await page.goto(`${origin}/?all=1`); await button.waitFor(); assert.equal(await button.isDisabled(), true);
  checks.push("all applied filters leave one visible disabled native Add filter button");
  await page.goto(`${origin}/?loading=1`); await button.waitFor(); assert.equal(await button.isDisabled(), true);
  checks.push("native loading state prevents opening the menu");
  assert.deepEqual(errors, []);
  await writeFile(resolve(proof, "BROWSER_RESULT.json"), JSON.stringify({ status: "passed", checks, page_errors: errors, scope: "Actual public Medusa UI instance and controls; no backend acceptance" }, null, 2));
} catch (error) {
  await page.screenshot({ path: resolve(proof, "BROWSER_FAILURE.png"), fullPage: true }).catch(() => undefined);
  await writeFile(resolve(proof, "BROWSER_RESULT.json"), JSON.stringify({ status: "failed", checks, page_errors: errors, error: String(error) }, null, 2));
  throw error;
} finally { await browser.close(); await new Promise<void>(resolve => server.close(() => resolve())); }
