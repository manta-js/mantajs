// Actual Core commerceScreen, native ReservationList/ReservationListTable,
// columns, filters, query parser, table and permission context are rendered.
// HTTP hooks, view-config flag/layout shell and ActionMenu/Prompt leaves are
// fixtures; this is neither browser interaction nor backend authorization.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { PassThrough } from "node:stream";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { build, stop } from "esbuild";
import React from "react";
import { renderToPipeableStream } from "react-dom/server";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { readCommercePermissions } from "../build/generation/core-commerce-permissions.mts";

type Action = { label: string; to?: string; onClick?: () => Promise<void> };
declare global { var __nativeReservations: { space: "b2b" | "b2c"; queries: Record<string, unknown>[]; groups: { actions: Action[] }[]; deleted: string[]; confirmed: boolean; filters: {key:string;label:string}[]; i18n: any }; }
const require = createRequire(import.meta.url);
const core = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const native = path.resolve(core, "../dashboard/src");
const generator = path.join(core, "build/generate.mts");
const generatorSource = await readFile(generator, "utf8");
const entry = generatorSource.match(/reservationList:\s*"([^"]+)"/)?.[1];
assert.equal(entry, "reservations/reservation-list", "Core must register the native Reservation list in its standalone bundle");
const metadata = readCommercePermissions({ dashboardRoot: path.dirname(native), draftSource: generator, entries: { reservationList: entry }, draftScreens: {} });
const i18next = require("i18next");
const english = i18next.createInstance();
await english.init({ lng: "en", resources: { en: { translation: JSON.parse(await readFile(path.join(native, "i18n/translations/en.json"), "utf8")) } }, interpolation: { escapeValue: false } });
const fixtureReservation = { id: "res_one", inventory_item: { id: "i_one", sku: "IND-42" }, description: "Factory line reservation", created_at: "2026-12-11T00:00:00.000Z", quantity: 3 };
const provider = path.join(native, "providers/permissions-provider/index.ts");
const built = await build({
  stdin: { contents: `export {default as Page,handle} from ${JSON.stringify(path.join(core, "src/admin/routes/b2b/reservations/page.tsx"))};export {PermissionsProvider} from ${JSON.stringify(provider)};`, loader: "tsx", resolveDir: core },
  bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic",
  banner: { js: `import {createRequire as createNodeRequire} from "node:module"; const require=createNodeRequire(${JSON.stringify(import.meta.url)});` },
  plugins: [{ name: "precise-native-reservation-boundaries", setup(builder) {
    builder.onResolve({ filter: /^file:\/\// }, args => ({ path: args.path, external: true }));
    builder.onResolve({ filter: /^(react(?:\/jsx-runtime)?|react-router-dom|@medusajs\/icons)$/ }, args => ({ path: pathToFileURL(require.resolve(args.path)).href, external: true }));
    builder.onResolve({ filter: /^@medusajs\/ui$/ }, args => args.kind === "require-call" ? ({ path: require.resolve(args.path), external: true }) : ({ path: "ui", namespace: "fixture" }));
    builder.onResolve({ filter: /^@medusajs\/dashboard\/hooks$/ }, () => ({ path: "host-guard", namespace: "fixture" }));
    builder.onResolve({ filter: /commerce-permissions$/ }, () => ({ path: "metadata", namespace: "fixture" }));
    builder.onResolve({ filter: /\/screens\.js$/ }, () => ({ path: "native-registry", namespace: "fixture" }));
    builder.onResolve({ filter: /components\/layout-composer$/ }, () => ({ path: "layout", namespace: "fixture" }));
    builder.onResolve({ filter: /providers\/feature-flag-provider$/ }, () => ({ path: "flags", namespace: "fixture" }));
    builder.onResolve({ filter: /configurable-reservation-list-table$/ }, () => ({ path: "unselected-configurable", namespace: "fixture" }));
    builder.onResolve({ filter: /providers\/commerce-space-provider$/ }, () => ({ path: "space", namespace: "fixture" }));
    builder.onResolve({ filter: /hooks\/api\/reservations(?:\.tsx)?$/ }, () => ({ path: "http-reservations", namespace: "fixture" }));
    builder.onResolve({ filter: /hooks\/api\/stock-locations$/ }, () => ({ path: "http-locations", namespace: "fixture" }));
    builder.onResolve({ filter: /components\/table\/data-table$/ }, () => ({ path: "native-table", namespace: "fixture" }));
    builder.onResolve({ filter: /components\/common\/action-menu$/ }, () => ({ path: "action-menu", namespace: "fixture" }));
    builder.onResolve({ filter: /^react-i18next$/ }, () => ({ path: "i18n", namespace: "fixture" }));
    builder.onLoad({ filter: /.*/, namespace: "fixture" }, args => ({ loader: "jsx", resolveDir: core, contents:
      args.path === "ui" ? `export * from ${JSON.stringify(pathToFileURL(require.resolve("@medusajs/ui")).href)};export const usePrompt=()=>async()=>globalThis.__nativeReservations.confirmed;`
      : args.path === "host-guard" ? `export {PermissionGuard} from ${JSON.stringify(path.join(native, "components/common/permission-guard/permission-guard.tsx"))};`
      : args.path === "metadata" ? `export const commercePermissions=${JSON.stringify(metadata)};`
      : args.path === "native-registry" ? `import {QueryClient} from '@tanstack/react-query';import {ReservationList} from ${JSON.stringify(path.join(native, "routes/reservations/reservation-list/reservation-list.tsx"))};export const screens={reservationList:{Component:ReservationList}};export const queryClient=new QueryClient();`
      : args.path === "layout" ? "const Root=({sections})=>sections.main;Root.Entry=({children})=>children;export const LayoutComposer=Root;"
      : args.path === "flags" ? "export const useFeatureFlag=()=>false;"
      : args.path === "unselected-configurable" ? "export const ConfigurableReservationListTable=()=>{throw Error('Configurable view is outside this test');};"
      : args.path === "space" ? "export const useCommerceSpace=()=>({space:globalThis.__nativeReservations.space});"
      : args.path === "http-reservations" ? `export const useReservationItems=query=>{globalThis.__nativeReservations.queries.push(query);return {reservations:[${JSON.stringify(fixtureReservation)}],count:41,isPending:false,isError:false};};export const useDeleteReservationItem=id=>({mutateAsync:async()=>globalThis.__nativeReservations.deleted.push(id)});`
      : args.path === "http-locations" ? "export const useStockLocations=()=>({stock_locations:[{id:'loc_one',name:'Factory warehouse'}]});"
      : args.path === "native-table" ? `import { _DataTable as Native } from ${JSON.stringify(path.join(native, "components/table/data-table/data-table.tsx"))};export const _DataTable=props=>{globalThis.__nativeReservations.filters=props.filters;return <Native {...props}/>;};`
      : args.path === "action-menu" ? "export const ActionMenu=({groups})=>{globalThis.__nativeReservations.groups.push(...groups);return <div>{groups.flatMap(g=>g.actions).map(a=><span key={a.label}>{a.label}</span>)}</div>;};"
      : "export const getI18n=()=>globalThis.__nativeReservations.i18n;export const useTranslation=()=>({t:globalThis.__nativeReservations.i18n.t.bind(globalThis.__nativeReservations.i18n),i18n:globalThis.__nativeReservations.i18n});",
    }));
  } }],
});
stop();
const loaded = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
const { TooltipProvider } = require("@medusajs/ui");
async function render(permissions: string[], space: "b2b" | "b2c" = "b2b", search = "") {
  globalThis.__nativeReservations = { space, queries: [], groups: [], deleted: [], confirmed: true, filters: [], i18n: english };
  const page = React.createElement(TooltipProvider, null, React.createElement(loaded.PermissionsProvider, { policy: { permissions, roles: [], covered_roles: [] }, isRbacEnabled: true }, React.createElement(loaded.Page)));
  const tree = React.createElement(MemoryRouter, { initialEntries: [`/b2b/reservations${search}`] }, React.createElement(Routes, null, React.createElement(Route, {path: "/b2b/reservations", element: page})));
  return await new Promise<string>((resolve, reject) => {
    const output = new PassThrough(); let html = "";
    output.on("data", chunk => { html += chunk.toString(); }); output.on("end", () => resolve(html)); output.on("error", reject);
    const stream = renderToPipeableStream(tree, { onAllReady() { stream.pipe(output); }, onError(error) { reject(error); } });
  });
}
const read = ["reservation_item:read", "stock_location:read"];

test("the Core native Reservation list keeps its read guard and denies mounting without read", async () => {
  assert.deepEqual(loaded.handle.permissions, ["reservation_item:read"]);
  assert.equal(loaded.handle.requireAll, true);
  const html = await render([]);
  assert.ok(!html.includes("Factory line reservation")); assert.deepEqual(globalThis.__nativeReservations.queries, []);
});

test("B2B native list retains Location/Created filters, API query and twenty-row pagination without Create", async () => {
  const created = { $gte: "2026-12-01T00:00:00.000Z" };
  const params = new URLSearchParams({ location_id: "loc_one", created_at: JSON.stringify(created), offset: "20" });
  const html = await render([...read, "reservation_item:create", "reservation_item:update", "reservation_item:delete"], "b2b", `?${params}`);
  assert.ok(html.includes("IND-42")); assert.ok(html.includes("Factory line reservation")); assert.ok(html.includes("40 of 41 results"));
  assert.ok(!html.includes('href="/b2b/reservations/create"'));
  assert.deepEqual(globalThis.__nativeReservations.filters.map(({key,label})=>({key,label})), [{key:"location_id",label:"Location"},{key:"created_at",label:"Created"}]);
  assert.deepEqual(globalThis.__nativeReservations.queries[0], { limit: 20, offset: 20, location_id: "loc_one", created_at: created, updated_at: undefined, order: "-created_at", quantity: undefined });
  const actions = globalThis.__nativeReservations.groups.flatMap(group => group.actions);
  assert.deepEqual(actions.map(action => action.label), ["Edit", "Delete"]); assert.equal(actions[0].to, "res_one/edit");
});

for (const [permission, expected] of [["reservation_item:update", ["Edit"]], ["reservation_item:delete", ["Delete"]], ["", []]] as const) test(`native Reservation actions reflect ${permission || "read-only"} independently`, async () => {
  await render([...read, ...(permission ? [permission] : [])]);
  assert.deepEqual(globalThis.__nativeReservations.groups.flatMap(group => group.actions).map(action => action.label), expected);
});

test("native Delete confirms before invoking its existing reservation mutation", async () => {
  await render([...read, "reservation_item:delete"]);
  const remove = globalThis.__nativeReservations.groups.flatMap(group => group.actions).find(action => action.label === "Delete")!;
  globalThis.__nativeReservations.confirmed = false; await remove.onClick!(); assert.deepEqual(globalThis.__nativeReservations.deleted, []);
  globalThis.__nativeReservations.confirmed = true; await remove.onClick!(); assert.deepEqual(globalThis.__nativeReservations.deleted, ["res_one"]);
});

test("the same native list retains Create for permitted personal commerce", async () => {
  const html = await render([...read, "reservation_item:create"], "b2c");
  assert.ok(html.includes('href="/b2b/reservations/create"'));
});
