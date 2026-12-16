import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { build, stop } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
declare global { var __nativeExport: { calls: unknown[][]; pages: Record<string, unknown>[][] }; }
const result = await build({
  entryPoints: [process.env.CSV_ROUTE_ENTRY || path.join(root, "src/api/admin/b2b/orders/export/route.ts")],
  bundle: true, write: false, format: "cjs", platform: "node", packages: "external",
  plugins: [{ name: "selector-boundary", setup(builder) {
    builder.onResolve({ filter: /steps\/company-resources$/ }, () => ({ path: "selection", namespace: "boundary" }));
    builder.onResolve({ filter: /workflows\/order-export$/ }, () => ({ path: "workflow", namespace: "boundary" }));
    builder.onResolve({ filter: /sales-scope$/ }, () => ({ path: "sales", namespace: "boundary" }));
    builder.onLoad({ filter: /.*/, namespace: "boundary" }, args => ({ loader: "js", contents:
      args.path === "selection" ? "export async function selectCompanyOrders(...args){globalThis.__nativeExport.calls.push(args);return {orders:globalThis.__nativeExport.pages.shift()||[],count:17,limit:args[2].limit,offset:args[2].offset};} export const companyOrderListInput=()=>({});export const listCompanyOrders=()=>({});"
      : args.path === "sales" ? "export const currentSalesScope=()=>undefined;export const salesCapability=()=>undefined;export const withSalesFilter=(_scope,filters)=>filters;export const salesCompanySql=()=>undefined;export const enrichSalesContext=(_scope,rows)=>rows;export const hasSalesSelection=()=>false;export const salesResourceSql=()=>undefined;"
      : "export const exportScopedOrdersWorkflow=()=>({run:async()=>({})});",
    }));
  } }],
});
// Packages remain external: native Medusa query validation runs unchanged.
const mod = { exports: {} as { GET?: (req: any, res: any) => Promise<unknown> } };
new Function("require", "module", "exports", result.outputFiles[0].text)(require, mod, mod.exports);
const GET = mod.exports.GET!;
stop();
function fixture(query: Record<string, unknown>, pages: Record<string, unknown>[][] = [[]]) {
  globalThis.__nativeExport = { calls: [], pages };
  const req: any = { query, allowed: [], scope: { marker: "authenticated-request-scope" }, params: {}, method: "GET" };
  const res: any = { chunks: [] as string[], value: undefined, headersSent: false, setHeader() {}, json(value: unknown) { this.value = value; return this; }, write(value: string) { this.chunks.push(value); return true; }, end() {}, destroy(error: Error) { throw error; } };
  return { req, res };
}
test("JSON export preserves validated native date, Region and Sales channel filters with Company scope", async () => {
  const f = fixture({ company_id: "company_A", created_at: { $gte: "2026-01-01" }, updated_at: { $lt: "2026-12-01" }, region_id: ["reg_A"], sales_channel_id: ["channel_A"], limit: "5", offset: "10" });
  await GET(f.req, f.res);
  const [scope, company, page, , filters] = globalThis.__nativeExport.calls[0] as any[];
  assert.equal(scope, f.req.scope); assert.equal(company, "company_A");
  assert.deepEqual(page, { limit: 5, offset: 10, order: undefined });
  assert.deepEqual(filters, { created_at: { $gte: "2026-01-01" }, updated_at: { $lt: "2026-12-01" }, region_id: ["reg_A"], sales_channel_id: ["channel_A"] });
  assert.equal(f.res.value.count, 17);
});
test("CSV normalizes native URL filters, fixes Company and intersects caller ID with each bounded cursor page", async () => {
  const rows = Array.from({ length: 100 }, (_, i) => ({ id: `order_${String(i).padStart(3, "0")}`, email: "test@example.test", total: 1, currency_code: "eur" }));
  const f = fixture({ format: "csv", company_id: "company_A", created_at: '{"$gte":"2026-01-01"}', updated_at: '{"$lt":"2026-12-01"}', region_id: "reg_A,reg_B", sales_channel_id: "channel_A", id: ["order_099", "order_100"], limit: "1", offset: "900" }, [rows, []]);
  await GET(f.req, f.res);
  assert.equal(globalThis.__nativeExport.calls.length, 2);
  for (const call of globalThis.__nativeExport.calls as any[][]) {
    assert.equal(call[0], f.req.scope); assert.equal(call[1], "company_A");
    assert.deepEqual(call[2], { limit: 100, offset: 0, order: "id" });
    assert.deepEqual(call[4].$and[0], { created_at: { $gte: "2026-01-01" }, updated_at: { $lt: "2026-12-01" }, region_id: ["reg_A", "reg_B"], sales_channel_id: ["channel_A"], id: ["order_099", "order_100"] });
    assert.equal(Object.hasOwn(call[4].$and[0], "company_id"), false);
  }
  assert.deepEqual((globalThis.__nativeExport.calls[1][4] as any).$and[1], { id: { $gt: "order_099" } });
  assert.ok(f.res.chunks.join("").includes("order_099"));
});
test("malformed native filters and invalid page bounds fail before reading or writing export rows", async () => {
  for (const query of [{ created_at: "{broken" }, { created_at: { $gte: {} } }, { region_id: 7 }, { sales_channel_id: {} }, { company_id: ["A", "B"] }, { limit: "101" }, { offset: "-1" }]) {
    const f = fixture({ format: "csv", ...query });
    await assert.rejects(GET(f.req, f.res));
    assert.deepEqual(globalThis.__nativeExport.calls, []); assert.deepEqual(f.res.chunks, []);
  }
});

test("GET JSON and cursor CSV Buyer exports require Customer read and retain bound participation on every page", async t => {
  const { MedusaModule } = require("@medusajs/framework/modules-sdk");
  const { RawQueryFragment } = require("@medusajs/framework/mikro-orm/core");
  t.mock.method(MedusaModule, "isInstalled", () => true);
  const fragments = (value: any): any[] => value && typeof value === "object" ? Object.entries(value).flatMap(([key, child]) => {
    const fragment = RawQueryFragment.getKnownFragment(key, false);
    return fragment ? [fragment] : fragments(child);
  }) : [];
  for (const format of [undefined, "csv"]) {
    const rows = Array.from({length: 100}, (_, i) => ({id: `order_${i}`,total:1,currency_code:"eur"}));
    const f = fixture({buyer_id: "A", ...(format ? {format} : {})}, format ? [rows, []] : [[]]);
    f.req.auth_context = {actor_type: "user", actor_id: "merchant"};
    f.req.rbac_context = {role_ids:["role"], permissions:["order:read"]};
    f.req.scope.resolve = () => ({graph: async () => ({data:[{id:"A"}]})});
    await assert.rejects(GET(f.req, f.res), (error: any) => error.type === "forbidden");
    assert.equal(globalThis.__nativeExport.calls.length, 0);
    f.req.rbac_context = {role_ids:["role"], permissions:["order:read", "customer:read"]};
    await GET(f.req, f.res);
    assert.equal(globalThis.__nativeExport.calls.length, format ? 2 : 1);
    const predicates = globalThis.__nativeExport.calls.map((call: any[]) => fragments(call[4]).find(fragment => /placed_by_actor_id/.test(fragment.sql)));
    for (const predicate of predicates) {
      assert.ok(predicate); assert.deepEqual(predicate.params, ["A", "A", "A"]);
      assert.match(predicate.sql, /placed_by_actor_type = 'customer'/);
      assert.ok(!predicate.sql.includes("'A'"));
    }
    if (format) assert.notEqual(predicates[0], predicates[1], "each CSV DB page rebuilds its transient predicate");
  }
});

const orderHeader = [
  "Order_ID", "Display_ID", "Order status", "Date", "Customer First name",
  "Customer Last name", "Customer Email", "Customer ID", "Shipping Address 1",
  "Shipping Address 2", "Shipping Country Code", "Shipping City", "Shipping Postal Code",
  "Shipping Region ID", "Fulfillment Status", "Payment Status", "Subtotal",
  "Shipping Total", "Discount Total", "Gift Card Total", "Refunded Total",
  "Tax Total", "Total", "Currency Code",
];

test("direct CSV has the full header even without orders and keeps sparse pages aligned", async () => {
  const empty = fixture({ format: "csv" });
  await GET(empty.req, empty.res);
  assert.equal(empty.res.chunks.join(""), orderHeader.join(",") + "\n");
  const rows = Array.from({length: 100}, (_, i) => ({id: "order_" + i}));
  const full = fixture({ format: "csv" }, [rows, [{id: "last", total: 0, currency_code: "eur"}]]);
  await GET(full.req, full.res);
  const lines = full.res.chunks.join("").split("\n");
  assert.equal(lines.length, 102);
  assert.equal(lines[0], orderHeader.join(","));
  assert.equal(lines[1].split(",").length, orderHeader.length);
  assert.deepEqual(lines[101].split(",").slice(22), ["0", "eur"]);
});

test("an empty asynchronous CSV contains exactly the same order header", async () => {
  const { PassThrough } = await import("node:stream");
  const writeStream = new PassThrough();
  let csv = "";
  writeStream.on("data", chunk => { csv += chunk; });
  const file = { getUploadStream: async () => ({writeStream, promise: Promise.resolve(), fileKey: "empty"}) };
  const writer = await build({
    entryPoints: [path.join(root, "src/lib/order-export.ts")],
    bundle: true, write: false, format: "cjs", platform: "node", packages: "external",
  });
  stop();
  const target = {exports: {} as any};
  const load = (name: string) => name === "@medusajs/medusa/core-flows"
    ? {getOrdersListWorkflow: () => ({run: async () => ({result: []})})}
    : require(name);
  new Function("require", "module", "exports", writer.outputFiles[0].text)(load, target, target.exports);
  await target.exports.writeScopedOrderExport({select: [], attribution: {type: "personal"}}, {container: {resolve: () => file}});
  assert.equal(csv, orderHeader.join(",") + "\n");
});
