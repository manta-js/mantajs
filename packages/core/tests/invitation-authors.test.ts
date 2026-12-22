import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { Modules } from "@medusajs/framework/utils";
import { companyInvitations } from "../src/lib/admission-api";
import { companyTeamInvitations } from "../src/lib/team-api";

function fixture() {
  const calls: any[] = [];
  const rows = ["customer-looking-merchant", "user-looking-member", "foreign", "deleted", "ambiguous", null, "user-looking-member"].map((created_by, index) => ({
    id: `invitation-${index}`, company_id: "company", created_by, role: "member", email: `invite-${index}@example.test`,
    status: index === 1 ? "accepted" : "pending", expires_at: new Date(Date.now() + 60000),
    accepted_at: index === 1 ? "2026-12-10T12:00:00Z" : null, delivery_status: "not_sent", token_hash: "secret-hash",
  }));
  const users = [{ id: "customer-looking-merchant", first_name: "Maya", last_name: "Merchant", email: "maya@example.test", metadata: { private: true } }, { id: "ambiguous", email: "ambiguous-merchant@example.test" }];
  const customers = [{ id: "user-looking-member", first_name: "Alex", last_name: "Buyer", email: "alex@example.test", phone: "private-phone" }, { id: "foreign", email: "foreign@example.test" }, { id: "ambiguous", email: "ambiguous-member@example.test" }];
  const svc: any = {
    retrieveCompany: async () => ({ id: "company", status: "active" }),
    listAndCountCompanyInvitations: async (filters: any, config: any) => { calls.push(["invitations", filters, config]); return [rows, 77]; },
    listBuyers: async (filters: any, config: any) => {
      calls.push(["buyers", filters, config]);
      return [{ company_id: "company", customer_id: "user-looking-member", role: "admin", active: true }, { company_id: "company", customer_id: "ambiguous", active: true }];
    },
  };
  const modules: any = {
    b2b_core: svc,
    [Modules.USER]: { listUsers: async (filters: any, config: any) => { calls.push(["users", filters, config]); return users.filter(row => filters.id.includes(row.id)); } },
    [Modules.CUSTOMER]: { retrieveCustomer: async () => ({ id: "user-looking-member" }), listCustomers: async (filters: any, config: any) => { calls.push(["customers", filters, config]); return customers.filter(row => filters.id.includes(row.id)); } },
  };
  const req: any = { method: "GET", query: { limit: "20", offset: "40" }, params: { company_id: "company" }, auth_context: { actor_type: "user", actor_id: "merchant" }, scope: { resolve: (key: string) => modules[key] } };
  const res: any = { data: undefined, headers: {} as any, setHeader(key: string, value: string) { this.headers[key] = value; }, json(value: any) { this.data = value; return this; } };
  return { req, res, calls, rows, svc, modules };
}

test("merchant monitors merchant and member invitations with bounded native identity lookups", async () => {
  const f = fixture();
  await companyInvitations(f.req, f.res);
  const result = f.res.data;
  assert.equal(result.count, 77); assert.equal(result.offset, 40);
  assert.deepEqual(result.invitations[0].issuer, { type: "merchant", name: "Maya Merchant", email: "maya@example.test" });
  assert.deepEqual(result.invitations[1].issuer, { type: "company_member", name: "Alex Buyer", email: "alex@example.test" });
  assert.equal(result.invitations[1].accepted_at, "2026-12-10T12:00:00Z");
  assert.deepEqual(result.invitations[6].issuer, result.invitations[1].issuer);
  for (const index of [2, 3, 4, 5]) assert.deepEqual(result.invitations[index].issuer, { type: "unknown", name: null, email: null });
  assert.equal(JSON.stringify(result).includes("secret-hash"), false);
  assert.equal(JSON.stringify(result).includes("private-phone"), false);
  assert.equal(JSON.stringify(result).includes("foreign@example.test"), false);
  assert.equal(f.res.headers["Cache-Control"], "private, no-store");
  assert.deepEqual(f.calls.find(row => row[0] === "invitations").slice(1), [{ company_id: "company" }, { take: 20, skip: 40, order: { created_at: "DESC", id: "ASC" } }]);
  for (const key of ["users", "buyers", "customers"]) assert.equal(f.calls.filter(row => row[0] === key).length, 1);
  const buyerQuery = f.calls.find(row => row[0] === "buyers");
  assert.equal(buyerQuery[1].company_id, "company");
  assert.equal(buyerQuery[2].take, 5);
  assert.deepEqual(f.calls.find(row => row[0] === "customers")[1], { id: ["user-looking-member", "ambiguous"] });
  for (const key of ["users", "customers"]) assert.deepEqual(f.calls.find(row => row[0] === key)[2].select, ["id", "email", "first_name", "last_name"]);
});

test("empty merchant invitation pages never load native identities", async () => {
  const f = fixture(); f.svc.listAndCountCompanyInvitations = async () => [[], 0];
  await companyInvitations(f.req, f.res);
  assert.deepEqual(f.res.data.invitations, []); assert.deepEqual(f.calls, []);
});

test("Customers cannot use merchant issuer monitoring and Store invitation DTO stays private", async () => {
  const f = fixture(); f.req.auth_context = { actor_type: "customer", actor_id: "user-looking-member" };
  await assert.rejects(companyInvitations(f.req, f.res)); assert.equal(f.calls.length, 0);
  // Even an enriched internal record must pass through the Store whitelist.
  Object.assign(f.rows[0], { issuer: { type: "merchant", name: "Private Merchant", email: "private@example.test" }, last_issuer: { name: "Private Latest", email: "latest@example.test" }, revoker: { name: "Private Revoker" }, last_issued_by: "private-latest", last_issued_by_type: "user", revoked_by: "private-revoker", revoked_by_type: "user", revoked_at: "2026-12-11T00:00:00Z", expires_in_hours: 24, created_by_type: "user" });
  f.req.headers = { "x-manta-company-id": "company" };
  f.req.params = {};
  await companyTeamInvitations(f.req, f.res);
  assert.equal(f.res.data.invitations.length, f.rows.length);
  for (const row of f.res.data.invitations) assert.equal(row.role, "member");
  for (const row of f.res.data.invitations) for (const key of ["issuer", "last_issuer", "revoker", "created_by", "created_by_type", "last_issued_by", "last_issued_by_type", "revoked_by", "revoked_by_type", "revoked_at", "expires_in_hours", "token_hash"]) assert.equal(key in row, false);
  assert.equal(f.calls.some(row => row[0] === "users" || row[0] === "customers"), false);
});


test("Store refuses an invitation without an explicit Company role", async () => {
  const f = fixture();
  f.req.auth_context = { actor_type: "customer", actor_id: "user-looking-member" };
  Reflect.deleteProperty(f.rows[0], "role");
  f.req.headers = { "x-manta-company-id": "company" };
  f.req.params = {};
  await assert.rejects(companyTeamInvitations(f.req, f.res), /Unknown Company role/);
  assert.equal(f.res.data, undefined);
});

test("merchant resolves initial, latest issuer and revoker with a single bounded page lookup", async () => {
  const f = fixture();
  Object.assign(f.rows[1], { created_by_type: "customer", last_issued_by: "customer-looking-merchant", last_issued_by_type: "user", revoked_by: "user-looking-member", revoked_by_type: "customer", revoked_at: "2026-12-11T12:00:00Z" });
  await companyInvitations(f.req, f.res);
  const row = f.res.data.invitations[1];
  assert.deepEqual(row.issuer, { type: "company_member", name: "Alex Buyer", email: "alex@example.test" });
  assert.deepEqual(row.last_issuer, { type: "merchant", name: "Maya Merchant", email: "maya@example.test" });
  assert.deepEqual(row.revoker, row.issuer);
  assert.equal(row.revoked_at, "2026-12-11T12:00:00Z");
  assert.deepEqual(f.res.data.invitations[0].last_issuer, { type: "unknown", name: null, email: null }, "legacy latest issuer is never inferred from original author");
  for (const key of ["users", "buyers", "customers"]) assert.equal(f.calls.filter(call => call[0] === key).length, 1);
});

test("invitation search, effective expiry status and stable sort are sent to the database before count and paging", async () => {
  const f = fixture();
  f.req.query = { limit: "20", offset: "40", q: " invite_% ", status: "expired", order: "email" };
  await companyInvitations(f.req, f.res);
  const [, filters, config] = f.calls.find(call => call[0] === "invitations");
  assert.equal(filters.company_id, "company");
  assert.deepEqual(filters.email, { $ilike: "%invite\\_\\%%" });
  assert.deepEqual(filters.$or[0], { status: "expired" });
  assert.equal(filters.$or[1].status, "pending"); assert.ok(filters.$or[1].expires_at.$lte instanceof Date);
  assert.deepEqual(config, { take: 20, skip: 40, order: { email: "ASC", id: "ASC" } });
  assert.equal(f.res.data.count, 77);
  f.calls.length = 0; f.req.query = { status: "pending" };
  await companyInvitations(f.req, f.res);
  const pending = f.calls.find(call => call[0] === "invitations")[1];
  assert.equal(pending.status, "pending"); assert.ok(pending.expires_at.$gt instanceof Date); assert.equal(pending.$or, undefined);
});

test("invitation endpoint rejects unsupported filters and ordering before querying the page", async () => {
  for (const query of [{ status: "hidden" }, { status: ["pending"] }, { order: "email;drop table" }, { order: ["email"] }, { q: "a".repeat(255) }, { q: ["other"] }]) {
    const f = fixture(); f.req.query = query;
    await assert.rejects(companyInvitations(f.req, f.res));
    assert.equal(f.calls.some(call => call[0] === "invitations"), false);
  }
});
