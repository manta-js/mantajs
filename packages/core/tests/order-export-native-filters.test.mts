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
      : args.path === "sales" ? "export const currentSalesScope=()=>undefined;export const salesCapability=()=>undefined;export const withSalesFilter=(_scope,filters)=>filters;export const salesCompanySql=()=>undefined;export const enrichSalesContext=(_scope,rows)=>rows;export const hasSalesSelection=()=>false;"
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
    assert.equal(call[4].$and[0].company_id, undefined);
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
