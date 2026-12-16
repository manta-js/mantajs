import { invitationToken } from "../src/lib/admission-policy";
import { test } from "node:test";
import assert from "node:assert/strict";
import { submitAdmission, reviewAdmission, issueInvitation, changeInvitation, acceptInvitation } from "../src/modules/b2b-core/admission";
import * as admission from "../src/modules/b2b-core/admission";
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
test("closed issuance refuses issue and retry before any business lookup or mutation", async () => {
  for (const settings of [{ invitations_enabled: false, accept_url: "https://shop.example/accept" }, { invitations_enabled: true, accept_url: null }]) {
    const f = fixture({ registration_mode: "review", enabled: false, ...settings });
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

for (const action of ["issue", "retry", "revoke"] as const) {
  test(`Store team ${action} rechecks the Buyer after the Company lock when revocation wins the race`, async () => {
    const f = fixture({ registration_mode: "review", invitations_enabled: true, enabled: false, accept_url: "https://shop.example/accept" });
    let active = true;
    const events: string[] = [];
    f.owner.__container__.b2bBuyerService = { list: async (filters: any) => {
      events.push("buyer-read");
      assert.deepEqual(filters, { company_id: "company", customer_id: "customer", active: true });
      return active ? [{ company_id: "company", customer_id: "customer", active: true }] : [];
    } };
    const invitation = { id: "invitation", company_id: "company", status: "pending", expires_at: new Date(Date.now() + 100000) };
    f.owner.__container__.b2bCompanyInvitationService.list = async () => action === "issue" ? [] : [invitation];
    f.owner.__container__.b2bCompanyInvitationService.update = async () => { f.writes.push("mutation"); return [invitation]; };
    f.context.transactionManager.execute = async (sql?: string) => {
      if (sql?.includes('"b2b_company"') && sql.includes("for update")) {
        // Represents the earlier revokeBuyer transaction committing before this
        // transaction acquires the shared Company row lock.
        events.push("company-lock"); active = false;
      }
      return [{ id: "invitation", company_id: "company" }] as any;
    };
    assert.equal(active, true, "HTTP precheck saw an active Buyer");
    const mutation = action === "issue"
      ? () => (issueInvitation as any)(f.owner, "company", "a@example.test", "customer", 72, f.context, "customer")
      : () => (changeInvitation as any)(f.owner, "invitation", action, f.context, { company_id: "company", customer_id: "customer" });
    await assert.rejects(mutation, /Company access is not available/);
    assert.deepEqual(f.writes, []);
    assert.deepEqual(events, ["company-lock", "buyer-read"]);
  });
}

test("Store lifecycle refuses a foreign Company invitation in its own transaction", async () => {
  const f = fixture({ registration_mode: "review", invitations_enabled: true, enabled: false, accept_url: "https://shop.example/accept" });
  f.context.transactionManager.execute = async () => [{ id: "invitation", company_id: "foreign" }] as any;
  const invitation = { id: "invitation", company_id: "foreign", status: "pending", delivery_attempts: 0 };
  f.owner.__container__.b2bCompanyInvitationService.list = async () => [invitation];
  f.owner.__container__.b2bCompanyInvitationService.update = async () => { f.writes.push("mutation"); return [invitation]; };
  await assert.rejects(() => (changeInvitation as any)(f.owner, "invitation", "retry", f.context, { company_id: "company", customer_id: "customer" }), (error: any) => error.type === "not_found");
  assert.deepEqual(f.writes, []);
});

test("delivery attempts only update the matching token generation under Company then invitation locks", async () => {
  const f = fixture({});
  const row = { id: "invitation", company_id: "company", token_hash: "current-hash", status: "pending", expires_at: new Date(Date.now() + 60000), delivery_attempts: 4, delivery_status: "not_sent", delivery_error: null };
  const locks: string[] = [];
  f.context.transactionManager.execute = async (sql?: string) => {
    if (sql?.includes("for update")) locks.push(sql.includes('"b2b_company"') ? "company" : "invitation");
    return [{ id: row.id, company_id: row.company_id }] as any;
  };
  f.owner.__container__.b2bCompanyInvitationService.list = async () => [row];
  f.owner.__container__.b2bCompanyInvitationService.update = async ([data]: any[]) => { f.writes.push(data); Object.assign(row, data); return [row]; };
  const record = (admission as any).recordInvitationDelivery;
  assert.equal(typeof record, "function", "Atomic invitation delivery recording must be available");
  const stale = await record(f.owner, row.id, "old-hash", { delivery_status: "failed", delivery_error: "provider_failure" }, true, f.context);
  assert.equal(stale.applied, false); assert.deepEqual(f.writes, []); assert.equal(row.delivery_attempts, 4);
  assert.deepEqual(locks, ["company", "invitation"]);
  locks.length = 0;
  const current = await record(f.owner, row.id, "current-hash", { delivery_status: "sent", delivery_error: "" }, true, f.context);
  assert.equal(current.applied, true); assert.equal(row.delivery_attempts, 5); assert.equal(row.delivery_status, "sent");
  assert.deepEqual(locks, ["company", "invitation"]);
  const disabled = await record(f.owner, row.id, "current-hash", { delivery_status: "not_sent", delivery_error: "notifications_disabled" }, false, f.context);
  assert.equal(disabled.applied, true); assert.equal(row.delivery_attempts, 5);
});


test("Late delivery never returns a no longer usable invitation even when its generation is unchanged", async () => {
  for (const state of ["revoked", "accepted", "expired"] as const) {
    const f = fixture({});
    const row = { id: "invitation", company_id: "company", token_hash: "same-generation", status: state === "expired" ? "pending" : state, expires_at: new Date(state === "expired" ? 0 : Date.now()+60000), delivery_attempts: 2 };
    f.context.transactionManager.execute = async () => [{ id: row.id, company_id: row.company_id }] as any;
    f.owner.__container__.b2bCompanyInvitationService.list = async () => [row];
    f.owner.__container__.b2bCompanyInvitationService.update = async ([data]: any[]) => { f.writes.push(data); return [{...row,...data}]; };
    const result = await admission.recordInvitationDelivery(f.owner, row.id, row.token_hash, { delivery_status: "sent", delivery_error: "" }, true, f.context);
    assert.equal(result.applied, false, state); assert.deepEqual(f.writes, []); assert.equal(row.delivery_attempts, 2);
  }
});

function reviewFixture(companyId?: string) {
  const f = fixture({ registration_mode: "review", invitations_enabled: false, enabled: false, accept_url: null });
  const request = { id: "pending", customer_id: "authenticated-applicant", fingerprint: "fingerprint", payload, status: "pending" };
  f.rows.push(request);
  f.context.transactionManager.execute = async () => [{ id: "pending" }] as any;
  f.owner.__container__.b2bAdmissionRequestService.update = async ([input]: any[]) => { Object.assign(request, input); return [request]; };
  f.owner.createCompanyWithBilling_ = async () => { f.writes.push("company-created"); return { id: "company" }; };
  f.owner.grantBuyer = async (company: string, customer: string, context: any) => {
    f.writes.push({ company, customer, context });
    return { id: "buyer", company_id: company, customer_id: customer, active: true };
  };
  return { ...f, request, input: { decision: "approve", actor: "merchant", ...(companyId ? { company_id: companyId } : {}) } };
}
for (const existing of [false, true]) {
  test(`review approval activates the recorded applicant ${existing ? "in an explicit existing Company" : "in a new Company"} without invitation settings or email`, async () => {
    const f = reviewFixture(existing ? "company" : undefined);
    // Contact email is presentation data, never the membership identity.
    f.request.payload = { ...payload, contact: { ...payload.contact, email: "different@example.test" } };
    const result = await reviewAdmission(f.owner, "pending", f.input, f.context);
    assert.equal(result.admission_request.status, "approved");
    assert.equal(result.buyer.customer_id, "authenticated-applicant");
    assert.equal(result.buyer.active, true);
    assert.equal("invitation" in result, false); assert.equal("token" in result, false);
    const grant = f.writes.find(row => row?.customer);
    assert.equal(grant.company, "company");
    assert.equal(grant.customer, "authenticated-applicant");
    assert.equal(grant.context.transactionManager, f.context.transactionManager);
    assert.deepEqual(grant.context.actor, { type: "user", id: "merchant" });
    assert.equal(grant.context.origin, "admin");
    assert.equal(grant.context.buyer_role, existing ? "member" : "admin");
    assert.equal(f.writes.some(row => row?.token_hash), false);
    await assert.rejects(reviewAdmission(f.owner, "pending", f.input, f.context), /already been reviewed/);
    assert.equal(f.writes.filter(row => row?.customer).length, 1);
  });
}
test("explicit Company approval refuses suspended Company before granting applicant", async () => {
  const f = reviewFixture("company");
  f.owner.__container__.b2bCompanyService.list = async () => [{ id: "company", status: "suspended" }];
  await assert.rejects(reviewAdmission(f.owner, "pending", f.input, f.context), /Company is suspended/);
  assert.equal(f.request.status, "pending"); assert.deepEqual(f.writes, []);
});
