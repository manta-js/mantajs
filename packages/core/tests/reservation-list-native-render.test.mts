// Render the actual Core list and RemoteTable; only network, portfolio and the
// native table presentation are fixtures. This is not a browser acceptance run.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { build, stop } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";

declare global { var __reservationList: { requests: string[]; filters?: { key: string; type: string }[]; permission?: string }; }
const require = createRequire(import.meta.url);
const core = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { AdminGetReservationsParams } = require("@medusajs/medusa/api/admin/reservations/validators");
const compiled = await build({
  entryPoints: [path.join(core, "src/admin/routes/b2b/reservations/page.tsx")], bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic",
  plugins: [{ name: "reservation-list-boundaries", setup(builder) {
    builder.onResolve({ filter: /^(react(?:\/jsx-runtime)?|react-router-dom|@medusajs\/ui)$/ }, args => ({ path: pathToFileURL(require.resolve(args.path)).href, external: true }));
    builder.onResolve({ filter: /^@medusajs\/dashboard\/hooks$|react-i18next$|lib\/sales-portfolio$|lib\/api$|commerce\/screens$/ }, args => ({ path: args.path, namespace: "boundary" }));
    builder.onLoad({ filter: /.*/, namespace: "boundary" }, args => ({ loader: "jsx", contents:
      args.path === "@medusajs/dashboard/hooks" ? "export const PermissionGuard=({permission,children})=>{globalThis.__reservationList.permission=permission;return children;};"
      : args.path === "react-i18next" ? "export const useTranslation=()=>({t:key=>key});export const getI18n=()=>({t:(key,options)=>options?.defaultValue||key});"
      : args.path.endsWith("sales-portfolio") ? "export const hasPortfolioList=()=>false;export const useSalesPortfolio=()=>({loading:false});export const SalesPortfolioFilter=()=>null;export const salesPortfolioColumns=()=>[];"
      : args.path.endsWith("commerce/screens") ? "export const NativeRemoteTable=props=>{globalThis.__reservationList.filters=props.filters;return <div/>;};"
      : "export const date=x=>String(x);export const query=params=>new URLSearchParams(Object.entries(params).filter(([,v])=>v!==undefined)).toString();export const useResource=path=>{globalThis.__reservationList.requests.push(path);return {data:{reservations:[],count:0},loading:false,error:'',refresh(){}};};",
    }));
  } }],
});
stop();
const loaded = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString("base64")}`);

test("Reservations expose native date filters and pass valid operators, order and twenty-row pagination to the existing API", () => {
  const created = JSON.stringify({ $gte: "2026-12-01T00:00:00.000Z" });
  const updated = JSON.stringify({ $lte: "2026-12-11T00:00:00.000Z" });
  const params = new URLSearchParams({ created_at: created, updated_at: updated, offset: "20", order: "-created_at", q: "factory" });
  globalThis.__reservationList = { requests: [] };
  renderToStaticMarkup(React.createElement(MemoryRouter, { initialEntries: [`/b2b/reservations?${params}`] }, React.createElement(loaded.default)));
  assert.equal(globalThis.__reservationList.permission, "reservation_item:read");
  assert.deepEqual(globalThis.__reservationList.filters?.map(({ key, type }) => ({ key, type })), [{ key: "created_at", type: "date" }, { key: "updated_at", type: "date" }]);
  const url = new URL(globalThis.__reservationList.requests[0], "http://factory");
  assert.equal(url.pathname, "/admin/b2b/reservations");
  assert.equal(url.searchParams.get("limit"), "20");
  assert.equal(url.searchParams.get("offset"), "20");
  assert.equal(url.searchParams.get("order"), "-created_at");
  assert.equal(url.searchParams.get("q"), "factory");
  assert.equal(url.searchParams.get("created_at[$gte]"), "2026-12-01T00:00:00.000Z");
  assert.equal(url.searchParams.get("updated_at[$lte]"), "2026-12-11T00:00:00.000Z");
  const validated = AdminGetReservationsParams.parse({ limit: 20, offset: 20, order: "-created_at", q: "factory", created_at: { $gte: url.searchParams.get("created_at[$gte]") }, updated_at: { $lte: url.searchParams.get("updated_at[$lte]") } });
  assert.equal(validated.limit, 20);
});
