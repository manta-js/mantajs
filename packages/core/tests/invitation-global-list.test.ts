import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MedusaModule } from "@medusajs/framework/modules-sdk";
import { Modules } from "@medusajs/framework/utils";
import { RawQueryFragment } from "@medusajs/framework/mikro-orm/core";
import { GET as list } from "../src/api/admin/b2b/invitations/route";
import { GET as detail } from "../src/api/admin/b2b/invitations/[id]/route";
import { invitationMonitoringQuery } from "../src/lib/invitation-monitoring-api";
import { authorizeAdmin } from "../src/lib/authorize-admin";
import { SALES_SCOPE_KEY } from "../src/sales-scope";

const companies = ["A", "B", "C"].map(id => ({ id, name: `Company ${id}`, metadata: { private: true } }));
const invitation = (id: string, company_id: string, email: string, extra = {}) => ({
  id, company_id, email, status: "pending", expires_at: new Date("2050-01-01"), created_at: id,
  created_by: "merchant", created_by_type: "user", last_issued_by: "member", last_issued_by_type: "customer",
  revoked_by: "member", revoked_by_type: "customer", revoked_at: null, delivery_status: "failed", delivery_attempts: 2,
  delivery_error: "notification_provider_failed", token_hash: "PRIVATE_HASH", token: "PRIVATE_TOKEN", invitation_url: "PRIVATE_URL", provider_payload: { password: "PRIVATE_DELIVERY" }, ...extra,
});
const rows = [invitation("0", "B", "invite-b@example.test"), invitation("1", "A", "invite-a@example.test"), invitation("2", "A", "invite-z@example.test"), invitation("3", "C", "other@example.test"), invitation("4", "A", "expired@example.test", { expires_at: new Date(0) }), invitation("5", "deleted", "orphan@example.test")];
const buyers = [{ company_id: "A", customer_id: "member", active: false }, { company_id: "C", customer_id: "foreign", active: true }];
const fragments = (filters: any): any[] => Object.entries(filters).flatMap(([key, value]) => {
  const fragment = RawQueryFragment.getKnownFragment(key, false);
  return fragment ? [fragment] : ["$and", "$or"].includes(key) ? (value as any[]).flatMap(fragments) : [];
});
// Database-boundary oracle only: it evaluates the exact filters the public
// handlers submit. Assertions separately inspect the real bound ORM fragments.
function matches(row: any, filters: any): boolean {
  return Object.entries(filters).every(([key, value]: [string, any]) => {
    const fragment = RawQueryFragment.getKnownFragment(key, false);
    if (fragment) return fragment.sql.includes("invitation_company") ? companies.some(company => company.id === row.company_id) : fragment.sql === "false" ? false : fragment.params.includes(row.company_id ?? row.id);
    if (key === "$and") return value.every((part: any) => matches(row, part));
    if (key === "$or") return value.some((part: any) => matches(row, part));
    if (Array.isArray(value)) return value.includes(row[key]);
    if (value && typeof value === "object" && "$ilike" in value) return row[key].toLowerCase().includes(value.$ilike.slice(1, -1).replace(/\\([\\%_])/g, "$1").toLowerCase());
    if (value && typeof value === "object" && "$gt" in value) return new Date(row[key]) > value.$gt;
    if (value && typeof value === "object" && "$lte" in value) return new Date(row[key]) <= value.$lte;
    return row[key] === value;
  });
}
function fixture(query: any = {}, visible?: string[]) {
  const calls: { name: string; filters: any; config: any }[] = [];
  const select = (name: string, source: any[], filters: any, config: any) => {
    calls.push({ name, filters, config });
    const selected = source.filter(row => matches(row, filters));
    const fields = Object.entries(config.order ?? {}) as [string, string][];
    selected.sort((a, b) => { for (const [field, direction] of fields) { const cmp = String(a[field]).localeCompare(String(b[field])); if (cmp) return direction === "DESC" ? -cmp : cmp; } return 0; });
    return [selected.slice(config.skip ?? 0, (config.skip ?? 0) + config.take), selected.length];
  };
  const svc = {
    listAndCountCompanyInvitations: async (filters: any, config: any) => select("list", rows, filters, config),
    listCompanyInvitations: async (filters: any, config: any) => select("detail", rows, filters, config)[0],
    listCompanies: async (filters: any, config: any) => select("companies", companies, filters, config)[0],
    listBuyers: async (filters: any, config: any) => select("buyers", buyers, filters, config)[0],
  };
  const modules: any = {
    b2b_core: svc, logger: { info() {}, warn() {}, error() {}, debug() {} },
    [Modules.USER]: { listUsers: async (filters: any, config: any) => select("users", [{ id: "merchant", first_name: "Merchant", email: "merchant@example.test", metadata: { password: "PRIVATE_PROFILE" } }], filters, config)[0] },
    [Modules.CUSTOMER]: { listCustomers: async (filters: any, config: any) => select("customers", [{ id: "member", first_name: "Retained member", email: "member@example.test", phone: "PRIVATE_PHONE" }], filters, config)[0] },
    [SALES_SCOPE_KEY]: { actor_id: "merchant", restricted: true, user_ids: visible },
    sales_representative: { portfolioQuery: { portfolioPredicate: (column: string) => ({ sql: visible?.length ? `${column} in (${visible.map(() => "?").join(",")})` : "false", bindings: visible }) } },
  };
  const req: any = { query, params: {}, auth_context: { actor_type: "user", actor_id: "merchant" }, scope: { hasRegistration: (key: string) => visible !== undefined && [SALES_SCOPE_KEY, "sales_representative"].includes(key), resolve: (key: string) => modules[key] } };
  const res: any = { value: undefined, headers: {} as any, setHeader(key: string, value: string) { this.headers[key] = value; }, json(value: any) { this.value = value; return this; } };
  return { req, res, calls, svc };
}
test("global public route counts scoped Company invitations before paging, with stable sorting and bounded Company names", async () => {
  const f = fixture({ q: "invite", status: "pending", limit: "1", offset: "1", order: "email" }, ["A"]);
  const before = JSON.stringify(rows);await list(f.req, f.res);
  assert.equal(f.res.value.count, 2);assert.equal(f.res.value.offset, 1);assert.equal(f.res.value.limit, 1);
  assert.equal(f.res.value.invitations[0].id, "2");assert.deepEqual(f.res.value.invitations[0].company, { id: "A", name: "Company A" });
  const call = f.calls.find(call => call.name === "list")!;
  assert.deepEqual(call.config, { take: 1, skip: 1, order: { email: "ASC", id: "ASC" } });
  assert.deepEqual(call.filters.$and[0].email, { $ilike: "%invite%" });
  const sql = fragments(call.filters);assert.equal(sql.length, 2);assert.ok(sql.some(fragment => /invitation_company.deleted_at is null/.test(fragment.sql)));
  const scope = sql.find(fragment => !fragment.sql.includes("invitation_company"))!;assert.match(scope.sql, /company_id/);assert.deepEqual(scope.params, ["A"]);assert.equal(scope.sql.includes("'A'"), false);
  assert.equal(f.calls.find(call => call.name === "companies")!.config.take, 1);assert.equal(JSON.stringify(rows), before, "readonly monitoring preserves token, TTL and audit state");
  assert.equal(f.res.headers["Cache-Control"], "private, no-store");
});
test("global list includes every visible Company without an unbounded directory lookup, and excludes deleted Company invitations", async () => {
  const f = fixture({ limit: 100, order: "created_at" });await list(f.req, f.res);
  assert.equal(f.res.value.count, 5);assert.deepEqual(f.res.value.invitations.map((row: any) => row.company_id), ["B", "A", "A", "C", "A"]);
  const names = f.calls.filter(call => call.name === "companies");assert.equal(names.length, 1);assert.equal(names[0].config.take, 3);assert.deepEqual(names[0].config.select, ["id", "name"]);
});
test("Company filters validate scope before invitation selection; detail returns the same nonleaking 404 for foreign and missing IDs", async () => {
  const company = fixture({ company_id: "B" }, ["A"]);await assert.rejects(list(company.req, company.res), /Company resource not found/);assert.equal(company.calls.some(call => call.name === "list"), false);
  for (const id of ["0", "missing", "5"]) {const f = fixture({}, ["A"]);f.req.params.id = id;await assert.rejects(detail(f.req, f.res), /Invitation resource not found/);assert.equal(f.calls.length, 1);}
  const scoped = fixture({ company_id: "A", status: "pending" }, ["A"]);await list(scoped.req, scoped.res);assert.equal(scoped.res.value.count, 2);
});
test("email exact search, literal q, effective expired/pending and zero-portfolio selection remain database filters", async () => {
  const exact = fixture({ email: "INVITE-A@EXAMPLE.TEST", q: "invite" });await list(exact.req, exact.res);assert.equal(exact.res.value.count, 1);
  const literal = fixture({ q: " x_%\\ " });await list(literal.req, literal.res);assert.equal(literal.res.value.count, 0);assert.deepEqual(literal.calls[0].filters.email, { $ilike: "%x\\_\\%\\\\%" });
  const expired = fixture({ status: "expired" });await list(expired.req, expired.res);assert.deepEqual(expired.res.value.invitations.map((row: any) => row.id), ["4"]);assert.equal(expired.res.value.invitations[0].status, "expired");
  const empty = fixture({}, []);await list(empty.req, empty.res);assert.equal(empty.res.value.count, 0);assert.deepEqual(empty.calls.map(call => call.name), ["list"]);
});
test("global audit profiles are page-bounded and scoped to each row Company, including retained inactive members", async () => {
  const f = fixture({ order: "created_at" });await list(f.req, f.res);
  const a = f.res.value.invitations.find((row: any) => row.company_id === "A"), c = f.res.value.invitations.find((row: any) => row.company_id === "C");
  assert.deepEqual(a.issuer, { type: "merchant", name: "Merchant", email: "merchant@example.test", first_name: "Merchant", last_name: null });assert.deepEqual(a.last_issuer, { type: "company_member", name: "Retained member", email: "member@example.test", first_name: "Retained member", last_name: null });assert.deepEqual(a.revoker, a.last_issuer);
  assert.deepEqual(c.last_issuer, { type: "unknown", name: null, email: null, first_name: null, last_name: null }, "a membership in A does not identify a Company C actor");
  for (const name of ["users", "buyers", "customers"]) assert.equal(f.calls.filter(call => call.name === name).length, 1);
  assert.ok(f.calls.find(call => call.name === "buyers")!.config.take <= 3 * f.res.value.invitations.length);
  for (const name of ["users", "customers"]) assert.deepEqual(f.calls.find(call => call.name === name)!.config.select, ["id", "email", "first_name", "last_name"]);
  const serial = JSON.stringify(f.res.value);for (const secret of ["PRIVATE_", "token_hash", "invitation_url", "provider_payload", "metadata", "phone"]) assert.equal(serial.includes(secret), false, secret);
});
test("public detail is reloadable and uses the same safe Company/audit DTO, without fabricating unknown delivery codes", async () => {
  const f = fixture({}, ["A"]);f.req.params.id = "1";await detail(f.req, f.res);
  assert.equal(f.res.value.invitation.id, "1");assert.deepEqual(f.res.value.invitation.company, { id: "A", name: "Company A" });assert.equal(f.res.value.invitation.delivery_error, "notification_provider_failed");
  f.svc.listCompanyInvitations = async () => [{ ...rows[1], delivery_error: "PRIVATE_PROVIDER_CREDENTIAL" }];await detail(f.req, f.res);assert.equal(f.res.value.invitation.delivery_error, null);assert.equal(JSON.stringify(f.res.value).includes("PRIVATE_"), false);
});
test("malformed and unbounded query shapes fail before database reads; customers cannot call merchant GETs", async () => {
  for (const query of [{ limit: 101 }, { limit: [1] }, { limit: true }, { offset: -1 }, { q: {} }, { q: "x".repeat(255) }, { company_id: [] }, { company_id: "" }, { email: "bad" }, { status: "all" }, { order: "token_hash" }, { fields: "*" }]) {
    const f = fixture(query);await assert.rejects(list(f.req, f.res), /valid invitation/);assert.equal(f.calls.length, 0);
  }
  assert.deepEqual(invitationMonitoringQuery({ query: {} } as any), { order: "-created_at", limit: 20, offset: 0 });
  for (const handler of [list, detail]) {const f = fixture();f.req.auth_context.actor_type = "customer";await assert.rejects(handler(f.req, f.res), /Merchant authentication required/);assert.equal(f.calls.length, 0);}
});
test("native Company read policy covers collection and detail; scoped RBAC context never gains this global API", async t => {
  const source = readFileSync(join(__dirname, "../src/api/middlewares.ts"), "utf8");
  assert.match(source, /\["admission-requests", "admission-settings", "invitations"\]/);assert.match(source, /\^\/admin\/b2b\/\$\{resource\}\(\?:\/\|\$\)/);
  t.mock.method(MedusaModule, "isInstalled", () => true);
  const guard = authorizeAdmin([{ resource: "b2b_company", operation: "read" }]);
  const req = (permissions: string[]) => ({ auth_context: { actor_type: "user", actor_id: "merchant" }, rbac_context: { role_ids: ["role"], permissions } } as any);
  await assert.rejects(async () => guard(req([]), {} as any, () => undefined), /Insufficient permissions/);
  await guard(req(["b2b_company:read"]), {} as any, () => undefined);
  const delegated = req(["*:* "]);delegated.rbac_context.scope = { type: "company", id: "A" };await assert.rejects(async () => guard(delegated, {} as any, () => undefined), /unscoped RBAC context/);
});

test("GET collection and detail survive Express query parsing, native policy/error responses and SDK JSON transport", async t => {
  const { default: express } = await import("express");
  const { createServer } = await import("node:http");
  const { errorHandler } = await import("@medusajs/framework/http");
  const { Client } = await import("@medusajs/js-sdk");
  t.mock.method(MedusaModule, "isInstalled", () => true);
  const f = fixture({}, ["A"]), app = express();
  const guard = authorizeAdmin([{ resource: "b2b_company", operation: "read" }]);
  // Native auth is the explicit boundary here; permissions, query parsing,
  // handler selection, HTTP errors and SDK serialization run for real.
  app.use((req: any, _res, next) => {req.scope = f.req.scope;req.auth_context = f.req.auth_context;req.rbac_context = { role_ids: ["role"], permissions: req.headers["x-test-read"] === "yes" ? ["b2b_company:read"] : [] };next();});
  const protect = (req: any, res: any, next: any) => {Promise.resolve(guard(req, res, next)).catch(next);};
  app.get("/admin/b2b/invitations", protect, (req, res, next) => {Promise.resolve(list(req as any, res as any)).catch(next);});
  app.get("/admin/b2b/invitations/:id", protect, (req, res, next) => {Promise.resolve(detail(req as any, res as any)).catch(next);});
  app.use(errorHandler());
  const server = createServer(app);await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve, reject) => {server.closeAllConnections();server.close(error => error ? reject(error) : resolve());}));
  const address = server.address();assert.ok(address && typeof address !== "string");const baseUrl = `http://127.0.0.1:${address.port}`;
  const sdk = new Client({ baseUrl, auth: { type: "session" } });
  const result = await sdk.fetch<any>("/admin/b2b/invitations", { query: { q: "invite", company_id: "A", status: "pending", limit: 1, offset: 1, order: "email" }, headers: { "x-test-read": "yes" } });
  assert.equal(result.count, 2);assert.equal(result.limit, 1);assert.equal(result.offset, 1);assert.equal(result.invitations[0].id, "2");assert.deepEqual(result.invitations[0].company, { id: "A", name: "Company A" });
  const selected = await sdk.fetch<any>("/admin/b2b/invitations/1", { headers: { "x-test-read": "yes" } });assert.equal(selected.invitation.id, "1");assert.equal(JSON.stringify(selected).includes("PRIVATE_"), false);
  assert.equal((await fetch(baseUrl + "/admin/b2b/invitations")).status, 403);
  assert.equal((await fetch(baseUrl + "/admin/b2b/invitations/1")).status, 403);
  assert.equal((await fetch(baseUrl + "/admin/b2b/invitations/0", { headers: { "x-test-read": "yes" } })).status, 404);
  assert.equal((await fetch(baseUrl + "/admin/b2b/invitations?company_id=B", { headers: { "x-test-read": "yes" } })).status, 404);
  assert.equal((await fetch(baseUrl + "/admin/b2b/invitations?limit=101", { headers: { "x-test-read": "yes" } })).status, 400);
});
