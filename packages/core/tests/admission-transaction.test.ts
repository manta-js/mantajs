import { invitationToken } from "../src/lib/admission-policy";
import { test } from "node:test";
import assert from "node:assert/strict";
import { submitAdmission, reviewAdmission, issueInvitation, changeInvitation, acceptInvitation } from "../src/modules/b2b-core/admission";
const payload = { legal_name: "New company", country_code: "fr", currency_code: "eur", contact: { first_name: "A", last_name: "B", email: "buyer@example.test" }, billing_address: { address_1: "1 Street", city: "Paris", postal_code: "75001", country_code: "fr" } };
function fixture(settings: Record<string, unknown>) {
  const writes: any[] = [], rows: any[] = [];
  const owner: any = { baseRepository_: { serialize: async (value: any) => value },
    __container__: {
      b2bCompanyService: { list: async () => [{ id: "company", status: "active" }] },
      b2bAdmissionSettingService: { list: async () => [settings] },
      b2bAdmissionRequestService: { list: async (filters: any) => rows.filter(row => Object.entries(filters).every(([key, value]) => row[key] === value)), create: async ([input]: any[]) => { const row = { id: "request", ...input }; rows.push(row); writes.push(row); return [row]; } },
      b2bCompanyInvitationService: { list: async () => [], create: async ([input]: any[]) => { writes.push(input); return [{ id: "invite", ...input }]; } },
    },
    registerCompanyForCustomer: async (input: any) => { writes.push(input); return { id: "company", status: "active" }; },
    listBuyers: async () => [{ id: "buyer", company_id: "company", customer_id: "customer", active: true }],
  };
  const context = { transactionManager: { execute: async () => [], flush: async () => {} } };
  return { owner, context, writes, rows };
}
test("immediate admission creates its own Company and Buyer with an approved trace and no invitation", async () => {
  const f = fixture({ registration_mode: "immediate", invitations_enabled: false, enabled: false, accept_url: null });
  const result = await submitAdmission(f.owner, payload, "customer", f.context);
  assert.equal(result.admission_request.status, "approved");
  assert.equal(result.admission_request.customer_id, "customer");
  assert.equal(result.company.id, "company");
  assert.equal(result.buyer.customer_id, "customer");
  assert.equal("invitation" in result, false);
  assert.equal(f.writes[0].customer_id, "customer");
});
test("invitation-only refuses intake without creating a Company, Buyer or request", async () => {
  const f = fixture({ registration_mode: "invitation_only", invitations_enabled: true, accept_url: "https://shop.example/accept" });
  await assert.rejects(submitAdmission(f.owner, payload, "customer", f.context));
  assert.deepEqual(f.writes, []);
});
test("closed issuance refuses approve, issue and retry before any business lookup or mutation", async () => {
  for (const settings of [{ invitations_enabled: false, accept_url: "https://shop.example/accept" }, { invitations_enabled: true, accept_url: null }]) {
    const f = fixture({ registration_mode: "review", enabled: false, ...settings });
    await assert.rejects(reviewAdmission(f.owner, "pending", { decision: "approve", actor: "user" }, f.context));
    await assert.rejects(issueInvitation(f.owner, "company", "a@example.test", "user", 72, f.context));
    await assert.rejects(changeInvitation(f.owner, "invitation", "retry", f.context));
    assert.deepEqual(f.writes, []);
  }
});

test("Buyer revocation invalidates earlier token issuance while a later explicit rotation remains usable", async () => {
  const secret = invitationToken();
  const f = fixture({ registration_mode: "review", invitations_enabled: false, accept_url: null });
  let grants = 0;
  const invitation = { id: "invitation", company_id: "company", token_hash: secret.hash, email: payload.contact.email, status: "pending", expires_at: new Date(Date.now() + 100000), created_at: new Date(1), token_issued_at: new Date(2) };
  f.context.transactionManager.execute = async () => [{ id: "invitation", company_id: "company" }] as any;
  f.owner.__container__.b2bCompanyInvitationService.list = async () => [invitation];
  f.owner.__container__.b2bCompanyInvitationService.update = async () => [];
  f.owner.__container__.b2bBuyerService = { list: async () => [{ active: false, revoked_at: new Date(3) }] };
  f.owner.grantBuyer = async () => { grants++; return { customer_id: "customer", active: true }; };
  await assert.rejects(acceptInvitation(f.owner, secret.token, { id: "customer", email: payload.contact.email }, f.context));
  assert.equal(grants, 0);
  invitation.token_issued_at = new Date(4);
  const result = await acceptInvitation(f.owner, secret.token, { id: "customer", email: payload.contact.email }, f.context);
  assert.equal(result.buyer.customer_id, "customer"); assert.equal(grants, 1);
});
