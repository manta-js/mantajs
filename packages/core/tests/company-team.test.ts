import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import { GET as members } from "../src/api/store/b2b/companies/[company_id]/members/route";
import { GET as invitations, POST as issue } from "../src/api/store/b2b/companies/[company_id]/invitations/route";
import { POST as retry } from "../src/api/store/b2b/companies/[company_id]/invitations/[invitation_id]/retry/route";
import { POST as revoke } from "../src/api/store/b2b/companies/[company_id]/invitations/[invitation_id]/revoke/route";

function fixture() {
  const calls: any[] = [];
  const buyer = { id: "buyer", company_id: "A", customer_id: "actor", role: "admin", active: true, metadata: { private: true } };
  const company = { id: "A", status: "active" };
  const invitation = { id: "invite", company_id: "A", role: "member", email: "guest@example.test", status: "pending", expires_at: new Date(Date.now() + 3600000), token_hash: "secret-hash", metadata: { private: true }, created_by: "merchant" };
  const svc: any = {
    retrieveCompany: async () => company,
    listBuyers: async () => [buyer],
    listAndCountBuyers: async (filters: any, config: any) => { calls.push(["members", filters, config]); return [[buyer], 101]; },
    listAndCountCompanyInvitations: async (filters: any, config: any) => { calls.push(["invitations", filters, config]); return [[invitation], 102]; },
    listCompanyInvitations: async (filters: any) => { calls.push(["lookup", filters]); return filters.company_id === invitation.company_id && filters.id === invitation.id ? [invitation] : []; },
    listAdmissionSettings: async () => [{ invitations_enabled: true, enabled: false, accept_url: "https://shop.example.test/invite" }],
    issueCompanyTeamInvitation: async (...args: any[]) => { calls.push(["issue", ...args]); return { invitation, token: "fresh-secret" }; },
    changeCompanyTeamInvitation: async (...args: any[]) => { calls.push(["change", ...args]); return { invitation, token: "rotated-secret" }; },
    recordInvitationDeliveryAtomic: async (_id: string, _hash: string, delivery: any) => ({ invitation: { ...invitation, ...delivery }, applied: true }),
  };
  const customerSvc = {
    retrieveCustomer: async () => ({ id: "actor", email: "actor@example.test" }),
    listCustomers: async (filters: any, config: any) => { calls.push(["customers", filters, config]); return [{ id: "actor", email: "actor@example.test", first_name: "Alice", last_name: "Buyer", metadata: { private: true }, phone: "secret" }]; },
  };
  const req: any = { method: "GET", query: { limit: "1", offset: "100" }, params: { company_id: "A", invitation_id: "invite" }, body: {}, auth_context: { actor_type: "customer", actor_id: "actor" }, scope: { resolve: (key: string) => key === "b2b_core" ? svc : customerSvc } };
  const res: any = { code: 200, headers: {} as any, data: undefined, setHeader(key: string, value: string) { this.headers[key] = value; }, status(code: number) { this.code = code; return this; }, json(data: any) { this.data = data; return this; } };
  return { req, res, calls, svc, buyer, company, invitation };
}

test("active Buyer sees paged members with a limited native Customer profile", async () => {
  const f = fixture();
  await members(f.req, f.res);
  assert.equal(f.res.headers["Cache-Control"], "private, no-store");
  assert.equal(f.res.data.count, 101);
  assert.equal(f.res.data.offset, 100);
  assert.deepEqual(f.calls.find(c => c[0] === "members").slice(1), [{ company_id: "A" }, { take: 1, skip: 100, order: { created_at: "ASC", id: "ASC" } }]);
  assert.deepEqual(f.res.data.members[0].customer, { id: "actor", email: "actor@example.test", first_name: "Alice", last_name: "Buyer" });
  assert.equal(JSON.stringify(f.res.data).includes("private"), false);
  assert.equal(JSON.stringify(f.res.data).includes("secret"), false);
});

test("all team routes reject non-customer actors, inactive Buyers, and inactive Companies", async () => {
  for (const handler of [members, invitations, issue, retry, revoke]) {
    for (const scenario of ["actor", "buyer", "company", "foreign"] as const) {
      const f = fixture();
      if (scenario === "actor") f.req.auth_context.actor_type = "user";
      if (scenario === "buyer") f.buyer.active = false;
      if (scenario === "company") f.company.status = "suspended";
      if (scenario === "foreign") f.buyer.company_id = "B";
      await assert.rejects(handler(f.req, f.res));
      assert.equal(f.calls.length, 0);
    }
  }
});

test("invitations list is paginated, scoped and excludes tokens and internal fields", async () => {
  const f = fixture();
  f.invitation.expires_at = new Date(0);
  await invitations(f.req, f.res);
  assert.equal(f.res.data.invitations[0].status, "expired");
  assert.equal(f.res.data.count, 102);
  assert.deepEqual(f.calls[0].slice(1), [{ company_id: "A" }, { take: 1, skip: 100, order: { created_at: "DESC", id: "ASC" } }]);
  for (const field of ["token_hash", "metadata", "created_by", "created_by_type", "last_issued_by", "last_issued_by_type", "revoked_by", "revoked_by_type", "revoked_at", "expires_in_hours", "token", "invitation_url"]) assert.equal(field in f.res.data.invitations[0], false);
});

test("an active Company Admin issues and retries through the existing lifecycle and delivery", async () => {
  const f = fixture();
  f.req.method = "POST";
  f.req.body = { email: "Guest@Example.test" };
  await issue(f.req, f.res);
  assert.equal(f.res.code, 201);
  assert.deepEqual(f.calls.find(c => c[0] === "issue"), ["issue", "A", "guest@example.test", "actor", 72, { buyer_role: undefined }]);
  assert.equal(f.res.data.token, "fresh-secret");
  assert.equal(new URL(f.res.data.invitation_url).searchParams.get("token"), "fresh-secret");
  assert.equal("token_hash" in f.res.data.invitation, false);
  f.req.body = {};
  await retry(f.req, f.res);
  assert.equal(f.res.data.token, "rotated-secret");
  assert.deepEqual(f.calls.find(c => c[0] === "change"), ["change", "A", "invite", "retry", "actor"]);
});

test("foreign invitation identifiers return 404 before retry or revoke", async () => {
  for (const handler of [retry, revoke]) {
    const f = fixture();
    f.invitation.company_id = "B";
    await assert.rejects(handler(f.req, f.res), (e: any) => e.type === "not_found");
    assert.equal(f.calls.some(c => c[0] === "change"), false);
  }
});

test("revoke never returns secrets, and strict bodies reject privilege injection", async () => {
  const f = fixture();
  await revoke(f.req, f.res);
  assert.deepEqual(Object.keys(f.res.data), ["invitation"]);
  assert.equal("token_hash" in f.res.data.invitation, false);
  for (const handler of [issue, retry, revoke]) {
    const x = fixture(); x.req.method = "POST";
    x.req.body = { email: "guest@example.test", company_id: "B", role: "admin" };
    await assert.rejects(handler(x.req, x.res));
    assert.equal(x.calls.some(c => ["issue", "change"].includes(c[0])), false);
  }
});

test("issuance and retry propagate existing paused-invitations policy without bypass", async () => {
  for (const handler of [issue, retry]) {
    const f = fixture(); f.req.method = "POST";
    f.req.body = handler === issue ? { email: "guest@example.test" } : {};
    const paused = async () => { throw new Error("Invitation issuance is paused"); };
    f.svc.issueCompanyTeamInvitation = paused; f.svc.changeCompanyTeamInvitation = paused;
    await assert.rejects(handler(f.req, f.res), /Invitation issuance is paused/);
  }
});

test("team list pagination rejects invalid windows before listing", async () => {
  for (const handler of [members, invitations]) {
    for (const query of [{ limit: "101" }, { limit: "0" }, { offset: "-1" }]) {
      const f = fixture(); f.req.query = query;
      await assert.rejects(handler(f.req, f.res));
      assert.equal(f.calls.length, 0);
    }
  }
});

test("a missing native Customer remains a null profile and empty pages do not load Customers", async () => {
  const f = fixture();
  const customerSvc = { retrieveCustomer: async () => ({ id: "actor" }), listCustomers: async () => [] };
  f.req.scope.resolve = (key: string) => key === "b2b_core" ? f.svc : customerSvc;
  await members(f.req, f.res);
  assert.equal(f.res.data.members[0].customer, null);
  f.svc.listAndCountBuyers = async () => [[], 0];
  customerSvc.listCustomers = async () => { throw new Error("must not load an empty page"); };
  await members(f.req, f.res);
  assert.deepEqual(f.res.data.members, []);
});

test("Members retain team visibility but cannot read or act on invitations", async () => {
  for (const handler of [invitations, issue, retry, revoke]) {
    const f = fixture();
    Object.assign(f.buyer, { role: "member" });
    if (handler !== invitations) f.req.method = "POST";
    if (handler === issue) f.req.body = { email: "guest@example.test" };
    await assert.rejects(handler(f.req, f.res), (error: any) => error.type === "forbidden");
    assert.deepEqual(f.calls, []);
    assert.equal(f.res.data, undefined);
    await members(f.req, f.res);
    assert.equal(f.res.data.members[0].role, "member");
  }
});

test("unknown or absent persisted roles cannot unlock team invitation details", async () => {
  for (const role of [undefined, null, "unknown"]) {
    const f = fixture();
    Object.assign(f.buyer, { role });
    await assert.rejects(invitations(f.req, f.res), (error: any) => error.type === "forbidden");
    assert.deepEqual(f.calls, []);
  }
});

test("the Store cannot issue or renew Company Admin links", async () => {
  const create = fixture();
  create.req.method = "POST";
  create.req.body = { email: "promote@example.test", role: "admin" };
  await assert.rejects(issue(create.req, create.res));
  assert.deepEqual(create.calls, []);
  const renewal = fixture();
  renewal.invitation.role = "admin";
  await assert.rejects(retry(renewal.req, renewal.res), (error: any) => error.type === "forbidden");
  assert.deepEqual(renewal.calls.map(call => call[0]), ["lookup"]);
});

test("the Store accepts member, returns member and rejects the old role spelling before issuing", async () => {
  const f = fixture();
  f.req.method = "POST";
  f.req.body = { email: "guest@example.test", role: "employee" };
  await assert.rejects(issue(f.req, f.res));
  assert.equal(f.calls.some(c => c[0] === "issue"), false);
  f.req.body = { email: "guest@example.test", role: "member" };
  await issue(f.req, f.res);
  assert.equal(f.res.code, 201);
  assert.equal(f.res.data.invitation.role, "member");
  assert.deepEqual(f.calls.find(c => c[0] === "issue")?.[5], { buyer_role: "member" });
});
