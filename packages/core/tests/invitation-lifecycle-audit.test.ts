import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { issueInvitation, changeInvitation } from "../src/modules/b2b-core/admission";
import { revokeInvitation, retryInvitation } from "../src/lib/admission-api";
import { Migration20261211050000 } from "../src/modules/b2b-core/migrations/Migration20261211050000";

function lifecycle() {
  const row: any = { id: "invite", company_id: "company", role: "member", email: "invited@example.test", created_by: "member", created_by_type: "customer", last_issued_by: "member", last_issued_by_type: "customer", status: "pending", expires_in_hours: 24, token_issued_at: new Date(1000), expires_at: new Date(86401000) };
  const writes: any[] = [];
  const owner: any = { baseRepository_: { serialize: async (value: any) => value }, __container__: {
    b2bCompanyService: { list: async () => [{ id: "company", status: "active" }] },
    b2bAdmissionSettingService: { list: async () => [{ registration_mode: "review", invitations_enabled: true, accept_url: "https://shop.example/accept" }] },
    b2bCompanyInvitationService: { list: async (filters: any) => typeof filters.id === "string" && filters.id === row.id ? [row] : [], update: async ([value]: any[]) => { writes.push(value); Object.assign(row, value); return [row]; }, create: async ([value]: any[]) => { writes.push(value); return [{ id: "new", ...value }]; } },
    b2bBuyerService: { list: async () => [{ company_id: "company", customer_id: "member", role: "admin", active: true }] },
  } };
  const context: any = { transactionManager: { execute: async () => [{ id: "invite", company_id: "company" }] } };
  return { owner, row, writes, context };
}

test("merchant renewal preserves initial author, records actual latest issuer and original TTL", async () => {
  const f = lifecycle();
  const result = await changeInvitation(f.owner, "invite", "retry", f.context, undefined, { id: "merchant", type: "user" });
  assert.equal(result.invitation.created_by, "member"); assert.equal(result.invitation.created_by_type, "customer");
  assert.equal(result.invitation.last_issued_by, "merchant"); assert.equal(result.invitation.last_issued_by_type, "user");
  assert.equal(+new Date(result.invitation.expires_at) - +new Date(result.invitation.token_issued_at), 24 * 3600000);
  assert.equal(result.invitation.expires_in_hours, 24);
  const revoked = await changeInvitation(f.owner, "invite", "revoke", f.context, undefined, { id: "second-merchant", type: "user" });
  assert.equal(revoked.invitation.revoked_by, "second-merchant"); assert.equal(revoked.invitation.revoked_by_type, "user");
  assert.ok(revoked.invitation.revoked_at instanceof Date);
  const revokedAt = +revoked.invitation.revoked_at;
  await changeInvitation(f.owner, "invite", "revoke", f.context, undefined, { id: "other", type: "user" });
  assert.equal(f.row.revoked_by, "second-merchant"); assert.equal(+f.row.revoked_at, revokedAt, "idempotent revoke retains first revocation actor/time");
});

test("member renewal of merchant invitation attributes member without changing original merchant", async () => {
  const f = lifecycle(); f.row.created_by = "merchant"; f.row.created_by_type = "user";
  await changeInvitation(f.owner, "invite", "retry", f.context, { company_id: "company", customer_id: "member" });
  assert.equal(f.row.created_by, "merchant"); assert.equal(f.row.last_issued_by, "member"); assert.equal(f.row.last_issued_by_type, "customer");
  await changeInvitation(f.owner, "invite", "revoke", f.context, { company_id: "company", customer_id: "member" });
  assert.equal(f.row.revoked_by, "member"); assert.equal(f.row.revoked_by_type, "customer");
});

test("issuance records both typed actors and chosen lifetime", async () => {
  for (const team of [undefined, "member"]) {
    const f = lifecycle(); f.owner.__container__.b2bCompanyInvitationService.list = async () => [];
    const result = await issueInvitation(f.owner, "company", "a@example.test", team || "merchant", 6, f.context, team);
    assert.equal(result.invitation.role, "member");
    assert.equal(result.invitation.created_by_type, team ? "customer" : "user");
    assert.equal(result.invitation.last_issued_by, team || "merchant");
    assert.equal(result.invitation.last_issued_by_type, team ? "customer" : "user");
    assert.equal(+result.invitation.expires_at - +result.invitation.token_issued_at, 6 * 3600000);
    assert.equal(result.invitation.expires_in_hours, 6);
  }
});

test("legacy lifetime uses valid issued-to-expiry duration and bounded 72-hour fallback", async () => {
  for (const [duration, expected] of [[12, 12], [0, 72], [200, 72]]) {
    const f = lifecycle(); delete f.row.expires_in_hours;
    f.row.expires_at = new Date(+f.row.token_issued_at + duration * 3600000);
    await changeInvitation(f.owner, "invite", "retry", f.context, undefined, { id: "merchant", type: "user" });
    assert.equal(f.row.expires_in_hours, expected);
  }
});

test("audit migration adds nullable unknown legacy actors and derives bounded lifetime without fabricating attribution", async () => {
  const sql: string[] = [];
  await Migration20261211050000.prototype.up.call({ addSql: (value: string) => sql.push(value) } as any);
  const text = sql.join("\n");
  assert.match(text, /last_issued_by/); assert.match(text, /revoked_by_type/); assert.match(text, /expires_in_hours/);
  assert.doesNotMatch(text, /set\s+"?last_issued_by"?\s*=\s*"?created_by/i);
  assert.doesNotMatch(text, /update.*created_by\s*=/i);
});


test("Admin retry and revoke supply the authenticated merchant actor without trusting body attribution", async () => {
  for (const [action, handler] of [["retry", retryInvitation], ["revoke", revokeInvitation]] as const) {
    const calls: unknown[][] = [];
    const row = { id: "invite", company_id: "company", role: "member", email: "a@example.test", status: "pending", token_hash: "private" };
    const svc = {
      changeCompanyInvitation: async (...args: unknown[]) => { calls.push(args); return { invitation: row, token: "token-generation" }; },
      listAdmissionSettings: async () => [{ registration_mode: "review", invitations_enabled: true, enabled: false, accept_url: "https://shop.example/accept" }],
      recordInvitationDeliveryAtomic: async () => ({ applied: true, invitation: row }),
    };
    const req: any = { method: "POST", params: { id: "invite" }, body: {}, auth_context: { actor_id: "authenticated-merchant", actor_type: "user" }, scope: { resolve: () => svc } };
    const res: any = { setHeader() {}, json(value: unknown) { return value; } };
    await handler(req, res);
    assert.deepEqual(calls, [["invite", action, "authenticated-merchant"]]);
    req.body = { last_issued_by: "forged" };
    await assert.rejects(handler(req, res)); assert.equal(calls.length, 1);
  }
});

test("invitation mutations recheck the issuer under the Company lock after demotion", async () => {
  for (const action of ["issue", "retry", "revoke"] as const) {
    const f = lifecycle();
    f.owner.__container__.b2bBuyerService.list = async () => [
      { company_id: "company", customer_id: "member", role: "member", active: true },
    ];
    const operation = action === "issue"
      ? issueInvitation(f.owner, "company", "new@example.test", "member", 24, f.context, "member")
      : changeInvitation(f.owner, "invite", action, f.context, { company_id: "company", customer_id: "member" });
    await assert.rejects(operation, (error: any) => error.type === "forbidden");
    assert.deepEqual(f.writes, []);
  }
});

test("only merchant renewal can reissue a historic Admin invitation", async () => {
  const f = lifecycle();
  f.row.role = "admin";
  const team = { company_id: "company", customer_id: "member" };
  await assert.rejects(changeInvitation(f.owner, "invite", "retry", f.context, team), (error: any) => error.type === "forbidden");
  assert.deepEqual(f.writes, []);
  const renewed = await changeInvitation(f.owner, "invite", "retry", f.context, undefined, { id: "merchant", type: "user" });
  assert.equal(renewed.invitation.role, "admin");
  await changeInvitation(f.owner, "invite", "revoke", f.context, team);
  assert.equal(f.row.status, "revoked");
});
