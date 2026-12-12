import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";

/** Execute with native `medusa exec` only in a fresh Factory database migrated
 * from this candidate. This is native service/PG integration, not an HTTP or UI receipt. */
export default async function ({ container }: any) {
  assert(readFileSync("/proc/self/cgroup", "utf8").includes("factory-jobs.slice"));
  assert.equal(process.env.MANTA_ADMISSION_TEST, "1");
  const url = new URL(process.env.DATABASE_URL!);
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/medusa_admission_test");
  const svc = container.resolve("b2b_core"), customers = container.resolve(Modules.CUSTOMER);
  const db = container.resolve(ContainerRegistrationKeys.PG_CONNECTION);
  assert.equal((await db.raw("select current_database() as name")).rows[0].name, "medusa_admission_test");
  const key = randomUUID();
  const [customer, foreign] = await customers.createCustomers([{ email: `admission-${key}@example.test` }, { email: `foreign-${key}@example.test` }]);
  const payload = { legal_name: `Admission ${key}`, vat_number: `TEST${key}`, country_code: "fr", currency_code: "eur", contact: { first_name: "Alex", last_name: "Test", email: customer.email }, billing_address: { address_1: "1 Test Street", city: "Paris", postal_code: "75001", country_code: "fr" } };
  const checks: string[] = [];
  const record = (id: string) => {
    checks.push(id);
    writeFileSync(path.join(path.dirname(process.env.ADMISSION_RECEIPT!), "ADMISSION_PROGRESS.json"), JSON.stringify({ status: "in_progress", checks }, null, 2));
  };
  const expectedColumns: Record<string, string[]> = {
    b2b_admission_request: ["id", "customer_id", "fingerprint", "status", "payload", "company_id", "reviewed_by", "reviewed_at", "reason", "created_at", "updated_at", "deleted_at"],
    b2b_company_invitation: ["id", "company_id", "email", "token_hash", "token_issued_at", "status", "expires_at", "created_by", "created_by_type", "last_issued_by", "last_issued_by_type", "revoked_by", "revoked_by_type", "revoked_at", "expires_in_hours", "accepted_customer_id", "accepted_at", "delivery_status", "delivery_attempts", "delivery_error", "created_at", "updated_at", "deleted_at"],
    b2b_admission_setting: ["id", "registration_mode", "invitations_enabled", "enabled", "accept_url", "created_at", "updated_at", "deleted_at"],
  };
  const tables = Object.keys(expectedColumns);
  const columns = (await db.raw("select table_name, column_name from information_schema.columns where table_schema = 'public' and table_name in (?, ?, ?)", tables)).rows;
  for (const [table, expected] of Object.entries(expectedColumns)) assert.deepEqual(columns.filter((row: any) => row.table_name === table).map((row: any) => row.column_name).sort(), [...expected].sort());
  const constraints = (await db.raw("select conrelid::regclass::text as table_name, contype as kind from pg_constraint where conrelid in ('b2b_admission_request'::regclass, 'b2b_company_invitation'::regclass, 'b2b_admission_setting'::regclass)")).rows;
  for (const table of tables) assert(constraints.some((row: any) => row.table_name === table && row.kind === "p"), `Missing primary key: ${table}`);
  for (const table of ["b2b_admission_request", "b2b_company_invitation"]) assert(constraints.some((row: any) => row.table_name === table && row.kind === "f"), `Missing Company foreign key: ${table}`);
  const require = createRequire(path.join(process.cwd(), "package.json"));
  const packageRoot = path.dirname(require.resolve("@mantajs/core/package.json"));
  assert.equal(JSON.parse(readFileSync(path.join(packageRoot, "package.json"), "utf8")).version, "1.1.0");
  const snapshotFile = path.join(packageRoot, ".medusa/server/src/modules/b2b-core/migrations/.snapshot-b2b-core.json");
  const snapshotTables = existsSync(snapshotFile) ? JSON.parse(readFileSync(snapshotFile, "utf8")).tables.map((table: any) => table.name) : [];
  const missingSnapshotTables = tables.filter(table => !snapshotTables.includes(table));
  const migration_contract = { real_database_columns_and_keys_verified: true, tables, orm_snapshot_available: existsSync(snapshotFile), orm_snapshot_missing_tables: missingSnapshotTables, orm_snapshot_status: missingSnapshotTables.length ? "stale_or_missing" : "tables_present_only", native_db_generate_replayed: false, limit: "Model/index/FK equivalence and zero-diff future generation require a separate native db:generate review; table presence alone does not establish it" };
  record("fresh_migration_has_three_admission_tables_columns_and_keys");
  await svc.saveAdmissionSettings({ registration_mode: "review", invitations_enabled: true, enabled: false, accept_url: "https://shop.example.test/business/invitations/accept" });
  const [, before] = await svc.listAndCountCompanies({}, { take: 1 });
  const { admission_request: request } = await svc.submitAdmissionRequest(payload, customer.id);
  assert.equal(request.status, "pending");
  const [, after] = await svc.listAndCountCompanies({}, { take: 1 });
  assert.equal(after, before); assert.equal((await svc.listBuyers({ customer_id: customer.id })).length, 0); record("pending_is_not_company_or_buyer");
  await assert.rejects(svc.submitAdmissionRequest(payload, foreign.id)); record("duplicate_pending_refused");
  await svc.saveAdmissionSettings({ invitations_enabled: false, accept_url: null });
  const reviews = await Promise.allSettled([svc.reviewAdmissionRequest(request.id, { decision: "approve", actor: "synthetic-global-user" }), svc.reviewAdmissionRequest(request.id, { decision: "approve", actor: "synthetic-global-user" })]);
  const reviewDiagnostic = reviews.map(result => result.status === "fulfilled" ? { status: result.status } : {
    status: result.status,
    name: String(result.reason?.name || "Error"),
    type: String(result.reason?.type || result.reason?.code || "unknown"),
    // Native driver messages can contain SQL values; redact every SQL string,
    // invitation-sized secret and hexadecimal digest before exporting errors.
    message: String(result.reason?.message || "Review failed").replace(/'[^']*'/g, "'[REDACTED]'").replace(/\b[A-Za-z0-9_-]{43,}\b/g, "[REDACTED]").slice(0, 1600),
  });
  writeFileSync(path.join(path.dirname(process.env.ADMISSION_RECEIPT!), "ADMISSION_REVIEW_DIAGNOSTIC.json"), JSON.stringify(reviewDiagnostic, null, 2));
  assert.equal(reviews.filter(result => result.status === "fulfilled").length, 1, JSON.stringify(reviewDiagnostic));
  assert.equal(reviews.filter(result => result.status === "rejected").length, 1);
  const approved = (reviews.find(result => result.status === "fulfilled") as PromiseFulfilledResult<any>).value;
  const [, afterApproval] = await svc.listAndCountCompanies({}, { take: 1 });
  assert.equal(afterApproval, before + 1); record("concurrent_approval_creates_one_company_and_buyer_with_issuance_disabled");
  const companyRows = (await db.raw("select id, status from b2b_company where id = ?", [approved.admission_request.company_id])).rows;
  writeFileSync(path.join(path.dirname(process.env.ADMISSION_RECEIPT!), "APPROVAL_DTO_DIAGNOSTIC.json"), JSON.stringify({ company_dto_kind: Array.isArray(approved.company) ? "array" : typeof approved.company, company_dto_keys: Object.keys(approved.company || {}), company_dto_id: approved.company?.id ?? null, company_dto_status: approved.company?.status ?? null, database_company: companyRows }, null, 2));
  assert.equal(companyRows.length, 1); assert.equal(companyRows[0].status, "active");
  assert.equal(approved.company.id, companyRows[0].id);
  assert.equal(approved.admission_request.status, "approved"); assert.equal(approved.company.status, "active");
  const buyers = await svc.listBuyers({ company_id: approved.company.id, customer_id: customer.id });
  assert.equal(buyers.length, 1); assert.equal(buyers[0].active, true);
  assert.equal(approved.buyer.id, buyers[0].id); assert.equal(approved.buyer.customer_id, request.customer_id);
  assert.equal(approved.invitation, undefined); assert.equal(approved.token, undefined);
  assert.equal((await svc.listCompanyInvitations({ company_id: approved.company.id })).length, 0);
  await assert.rejects(svc.reviewAdmissionRequest(request.id, { decision: "approve", actor: "synthetic-global-user" }));
  assert.equal((await svc.listBuyers({ company_id: approved.company.id, customer_id: customer.id })).length, 1);
  record("approval_grants_recorded_applicant_once_without_invitation_or_link_configuration");
  // Reusing a Company is explicit and attaches the request identity, even when
  // the contact's display email points at a different native Customer.
  const { admission_request: joinRequest } = await svc.submitAdmissionRequest({ ...payload, vat_number: `JOIN${key}`, contact: { ...payload.contact, email: customer.email } }, foreign.id);
  await svc.updateCompany(approved.company.id, { status: "suspended" });
  await assert.rejects(svc.reviewAdmissionRequest(joinRequest.id, { decision: "approve", actor: "synthetic-global-user", company_id: approved.company.id }));
  assert.equal((await svc.retrieveAdmissionRequest(joinRequest.id)).status, "pending");
  await svc.updateCompany(approved.company.id, { status: "active" });
  const joined = await svc.reviewAdmissionRequest(joinRequest.id, { decision: "approve", actor: "synthetic-global-user", company_id: approved.company.id });
  assert.equal(joined.buyer.customer_id, foreign.id); assert.equal(joined.buyer.active, true);
  assert.equal((await svc.listAndCountCompanies({}, { take: 1 }))[1], afterApproval);
  assert.equal((await svc.listBuyers({ company_id: approved.company.id, customer_id: foreign.id })).length, 1);
  record("explicit_existing_company_uses_recorded_customer_and_requires_active_company");
  await svc.revokeBuyer(approved.company.id, foreign.id);
  await svc.saveAdmissionSettings({ invitations_enabled: true, accept_url: "https://shop.example.test/business/invitations/accept" });
  // Merchant invitations keep their separate explicit acceptance contract.
  const employeeInvitation = await svc.issueCompanyInvitation(approved.company.id, foreign.email, "synthetic-global-user", 72);
  assert.notEqual(employeeInvitation.invitation.token_hash, employeeInvitation.token);
  await assert.rejects(svc.acceptCompanyInvitation(employeeInvitation.token, customer));
  const attempts = await Promise.allSettled([svc.acceptCompanyInvitation(employeeInvitation.token, foreign), svc.acceptCompanyInvitation(employeeInvitation.token, foreign)]);
  assert.equal(attempts.filter(result => result.status === "fulfilled").length, 1);
  assert.equal(attempts.filter(result => result.status === "rejected").length, 1);
  assert.equal((await svc.listBuyers({ company_id: approved.company.id, customer_id: foreign.id })).length, 1);
  await assert.rejects(svc.changeCompanyInvitation(employeeInvitation.invitation.id, "retry", "upgrade-merchant"));
  record("merchant_invitation_still_requires_matching_identity_and_one_time_acceptance");
  const invitation = await svc.issueCompanyInvitation(approved.company.id, foreign.email, "synthetic-global-user", 72);
  await svc.updateCompany(approved.company.id, { status: "suspended" });
  await svc.changeCompanyInvitation(invitation.invitation.id, "revoke", "upgrade-merchant");
  await svc.updateCompany(approved.company.id, { status: "active" });
  await assert.rejects(svc.acceptCompanyInvitation(invitation.token, foreign)); record("revocation_while_suspended_survives_reactivation");
  const expiring = await svc.issueCompanyInvitation(approved.company.id, foreign.email, "synthetic-global-user", 72);
  await svc.updateCompanyInvitations({ id: expiring.invitation.id, expires_at: new Date(0) });
  await assert.rejects(svc.acceptCompanyInvitation(expiring.token, foreign)); record("expired_invitation_does_not_grant");
  const retry = await svc.changeCompanyInvitation(expiring.invitation.id, "retry", "upgrade-merchant");
  await assert.rejects(svc.acceptCompanyInvitation(expiring.token, foreign));
  await svc.updateCompany(approved.company.id, { status: "suspended" });
  await assert.rejects(svc.acceptCompanyInvitation(retry.token, foreign)); record("rotation_invalidates_old_token_and_suspended_company_refused");
  await svc.updateCompany(approved.company.id, { status: "active" });
  await svc.acceptCompanyInvitation(retry.token, foreign); record("reactivated_company_accepts_valid_invitation");
  const revocable = await svc.issueCompanyInvitation(approved.company.id, foreign.email, "synthetic-global-user", 72);
  await svc.revokeBuyer(approved.company.id, foreign.id);
  await assert.rejects(svc.acceptCompanyInvitation(revocable.token, foreign));
  await svc.saveAdmissionSettings({ invitations_enabled: false });
  await assert.rejects(svc.changeCompanyInvitation(revocable.invitation.id, "retry", "upgrade-merchant"));
  await svc.saveAdmissionSettings({ invitations_enabled: true });
  const postRevocation = await svc.changeCompanyInvitation(revocable.invitation.id, "retry", "upgrade-merchant");
  await svc.saveAdmissionSettings({ invitations_enabled: false, registration_mode: "invitation_only" });
  await svc.acceptCompanyInvitation(postRevocation.token, foreign);
  await assert.rejects(svc.submitAdmissionRequest({ ...payload, vat_number: `CLOSED${key}` }, customer.id));
  record("revocation_invalidates_old_tokens_rotation_reauthorizes_and_existing_acceptance_survives_closed_settings");
  await svc.saveAdmissionSettings({ registration_mode: "immediate" });
  const immediate = await svc.submitAdmissionRequest({ ...payload, vat_number: `NOW${key}`, legal_name: `Immediate ${key}` }, customer.id);
  assert.equal(immediate.admission_request.status, "approved");
  assert.equal(immediate.buyer.customer_id, customer.id); assert.equal(immediate.buyer.active, true);
  assert.equal(immediate.invitation, undefined);
  await assert.rejects(svc.submitAdmissionRequest({ ...payload, vat_number: `NOW${key}` }, foreign.id));
  record("immediate_access_is_new_company_same_customer_and_approved_trace_without_invitation_or_auto_join");
  await svc.saveAdmissionSettings({ registration_mode: "review", invitations_enabled: true });
  const { admission_request: rejected } = await svc.submitAdmissionRequest({ ...payload, vat_number: `OTHER${key}` }, customer.id);
  await svc.reviewAdmissionRequest(rejected.id, { decision: "reject", reason: "Legal details could not be verified", actor: "synthetic-global-user" });
  assert.equal((await svc.retrieveAdmissionRequest(rejected.id)).status, "rejected");
  await assert.rejects(svc.reviewAdmissionRequest(rejected.id, { decision: "approve", actor: "synthetic-global-user" })); record("rejection_is_persistent_and_not_silently_approved");
  const { admission_request: resubmitted } = await svc.submitAdmissionRequest({ ...payload, vat_number: `OTHER${key}` }, customer.id);
  assert.notEqual(resubmitted.id, rejected.id); assert.equal(resubmitted.status, "pending");
  assert.equal(resubmitted.customer_id, customer.id);
  assert.equal((await svc.retrieveAdmissionRequest(rejected.id)).status, "rejected");
  record("same_customer_and_vat_can_resubmit_after_rejection_with_history_retained");

  // Real PostgreSQL fault after grantBuyer, before consuming this specific invitation.
  // Function/trigger names and the only interpolated fixture ID are constrained;
  // SQL parameters are used for business reads. No production test hook is added.
  const [faultCustomer] = await customers.createCustomers([{ email: `fault-${key}@example.test` }]);
  const faultInvitation = await svc.issueCompanyInvitation(approved.company.id, faultCustomer.email, "synthetic-global-user", 72);
  assert.match(faultInvitation.invitation.id, /^binv_[A-Za-z0-9_-]+$/);
  assert.match(faultCustomer.id, /^cus_[A-Za-z0-9_-]+$/);
  const functionName = `admission_fault_${key.replace(/-/g, "")}`;
  const triggerName = `admission_fault_trigger_${key.replace(/-/g, "")}`;
  assert.match(functionName, /^[a-z0-9_]+$/); assert.match(triggerName, /^[a-z0-9_]+$/);
  let faultCleanupComplete = false;
  try {
    await db.raw(`create function "${functionName}"() returns trigger language plpgsql as $$ begin
      if not exists (select 1 from b2b_buyer where company_id = NEW.company_id and customer_id = '${faultCustomer.id}' and active = true and deleted_at is null) then
        raise exception 'admission_fixture_did_not_observe_granted_buyer';
      end if;
      raise exception 'admission_fixture_after_buyer_grant';
    end $$`);
    await db.raw(`create trigger "${triggerName}" before update on b2b_company_invitation for each row when (NEW.id = '${faultInvitation.invitation.id}' and NEW.status = 'accepted') execute function "${functionName}"()`);
    await assert.rejects(svc.acceptCompanyInvitation(faultInvitation.token, faultCustomer), /admission_fixture_after_buyer_grant/);
    const buyerRows = (await db.raw("select id from b2b_buyer where company_id = ? and customer_id = ?", [approved.company.id, faultCustomer.id])).rows;
    assert.equal(buyerRows.length, 0, "grantBuyer must roll back physically, not remain as an inactive/soft-deleted row");
    const pending = (await db.raw("select status, accepted_customer_id, accepted_at from b2b_company_invitation where id = ?", [faultInvitation.invitation.id])).rows;
    assert.equal(pending.length, 1); assert.equal(pending[0].status, "pending");
    assert.equal(pending[0].accepted_customer_id, null); assert.equal(pending[0].accepted_at, null);
    record("database_fault_after_buyer_grant_rolls_back_buyer_and_keeps_invitation_pending");
  } finally {
    try { await db.raw(`drop trigger if exists "${triggerName}" on b2b_company_invitation`); }
    finally { await db.raw(`drop function if exists "${functionName}"()`); }
    faultCleanupComplete = true;
  }
  assert.equal((await db.raw("select 1 from pg_trigger where tgname = ?", [triggerName])).rows.length, 0);
  assert.equal((await db.raw("select 1 from pg_proc where proname = ?", [functionName])).rows.length, 0);
  assert(faultCleanupComplete);
  const recovered = await svc.acceptCompanyInvitation(faultInvitation.token, faultCustomer);
  const recoveredBuyers = (await db.raw("select id, active from b2b_buyer where company_id = ? and customer_id = ?", [approved.company.id, faultCustomer.id])).rows;
  assert.equal(recoveredBuyers.length, 1); assert.equal(recoveredBuyers[0].active, true);
  assert.equal(recovered.buyer.id, recoveredBuyers[0].id);
  const consumed = (await db.raw("select status, accepted_customer_id, accepted_at is not null as accepted from b2b_company_invitation where id = ?", [faultInvitation.invitation.id])).rows;
  assert.equal(consumed[0].status, "accepted"); assert.equal(consumed[0].accepted_customer_id, faultCustomer.id); assert.equal(consumed[0].accepted, true);
  record("after_fault_cleanup_same_token_creates_one_buyer_and_consumes_invitation");
  // Fail the review trace after Company + Buyer creation; both writes must
  // physically roll back with the still-pending request available for retry.
  const reviewFaultFunction = `admission_review_fault_${key.replace(/-/g, "")}`;
  const reviewFaultTrigger = `admission_review_trigger_${key.replace(/-/g, "")}`;
  const { admission_request: reviewFault } = await svc.submitAdmissionRequest({ ...payload, legal_name: `Review fault ${key}`, vat_number: `REVIEWFAULT${key}` }, faultCustomer.id);
  assert.match(reviewFault.id, /^badm_[A-Za-z0-9_-]+$/);
  const companiesBeforeReviewFault = (await svc.listAndCountCompanies({}, { take: 1 }))[1];
  const buyersBeforeReviewFault = (await svc.listBuyers({ customer_id: faultCustomer.id }, { take: null })).length;
  try {
    await db.raw(`create function "${reviewFaultFunction}"() returns trigger language plpgsql as $$ begin raise exception 'admission_fixture_after_review_buyer'; end $$`);
    await db.raw(`create trigger "${reviewFaultTrigger}" before update on b2b_admission_request for each row when (NEW.id = '${reviewFault.id}' and NEW.status = 'approved') execute function "${reviewFaultFunction}"()`);
    await assert.rejects(svc.reviewAdmissionRequest(reviewFault.id, { decision: "approve", actor: "synthetic-global-user" }), /admission_fixture_after_review_buyer/);
    assert.equal((await svc.listAndCountCompanies({}, { take: 1 }))[1], companiesBeforeReviewFault);
    assert.equal((await svc.listBuyers({ customer_id: faultCustomer.id }, { take: null })).length, buyersBeforeReviewFault);
    assert.equal((await svc.retrieveAdmissionRequest(reviewFault.id)).status, "pending");
    record("review_trace_fault_physically_rolls_back_company_and_buyer");
  } finally {
    try { await db.raw(`drop trigger if exists "${reviewFaultTrigger}" on b2b_admission_request`); }
    finally { await db.raw(`drop function if exists "${reviewFaultFunction}"()`); }
  }
  const recoveredReview = await svc.reviewAdmissionRequest(reviewFault.id, { decision: "approve", actor: "synthetic-global-user" });
  assert.equal(recoveredReview.buyer.customer_id, faultCustomer.id);
  record("review_retry_after_database_fault_grants_recorded_applicant");
  // Force the immediate admission trace write to fail after Company + Buyer
  // creation. A transaction must physically roll both records back.
  const immediateFaultFunction = `admission_immediate_fault_${key.replace(/-/g, "")}`;
  const immediateFaultTrigger = `admission_immediate_trigger_${key.replace(/-/g, "")}`;
  await svc.saveAdmissionSettings({ registration_mode: "immediate", invitations_enabled: false });
  const companiesBeforeFault = (await svc.listAndCountCompanies({}, { take: 1 }))[1];
  const buyersBeforeFault = (await svc.listBuyers({ customer_id: faultCustomer.id }, { take: null })).length;
  try {
    await db.raw(`create function "${immediateFaultFunction}"() returns trigger language plpgsql as $$ begin raise exception 'admission_fixture_after_immediate_buyer'; end $$`);
    await db.raw(`create trigger "${immediateFaultTrigger}" before insert on b2b_admission_request for each row when (NEW.customer_id = '${faultCustomer.id}' and NEW.status = 'approved') execute function "${immediateFaultFunction}"()`);
    await assert.rejects(svc.submitAdmissionRequest({ ...payload, legal_name: `Immediate fault ${key}`, vat_number: `FAULT${key}`, contact: { ...payload.contact, email: faultCustomer.email } }, faultCustomer.id), /admission_fixture_after_immediate_buyer/);
    assert.equal((await svc.listAndCountCompanies({}, { take: 1 }))[1], companiesBeforeFault);
    assert.equal((await svc.listBuyers({ customer_id: faultCustomer.id }, { take: null })).length, buyersBeforeFault);
    record("immediate_admission_trace_fault_physically_rolls_back_company_and_buyer");
  } finally {
    try { await db.raw(`drop trigger if exists "${immediateFaultTrigger}" on b2b_admission_request`); }
    finally { await db.raw(`drop function if exists "${immediateFaultFunction}"()`); }
    await svc.saveAdmissionSettings({ registration_mode: "review", invitations_enabled: true });
  }
  // Actual newly migrated model persistence and actor/lifetime transitions.
  const memberIssued = await svc.issueCompanyTeamInvitation(approved.company.id, `member-audit-${key}@example.test`, customer.id, 24);
  assert.equal(memberIssued.invitation.created_by, customer.id); assert.equal(memberIssued.invitation.created_by_type, "customer");
  const merchantRenewed = await svc.changeCompanyInvitation(memberIssued.invitation.id, "retry", "audit-merchant");
  assert.equal(merchantRenewed.invitation.created_by, customer.id); assert.equal(merchantRenewed.invitation.last_issued_by, "audit-merchant");
  assert.equal(merchantRenewed.invitation.last_issued_by_type, "user");
  assert.equal(+new Date(merchantRenewed.invitation.expires_at) - +new Date(merchantRenewed.invitation.token_issued_at), 24 * 3600000);
  const merchantRevoked = await svc.changeCompanyInvitation(memberIssued.invitation.id, "revoke", "audit-merchant");
  assert.equal(merchantRevoked.invitation.revoked_by, "audit-merchant"); assert.equal(merchantRevoked.invitation.revoked_by_type, "user"); assert(merchantRevoked.invitation.revoked_at);
  record("member_invitation_merchant_renew_and_revoke_persist_typed_authors_without_changing_original_or_lifetime");
  const merchantIssued = await svc.issueCompanyInvitation(approved.company.id, `merchant-audit-${key}@example.test`, "audit-merchant", 6);
  const memberRenewed = await svc.changeCompanyTeamInvitation(approved.company.id, merchantIssued.invitation.id, "retry", customer.id);
  assert.equal(memberRenewed.invitation.created_by, "audit-merchant"); assert.equal(memberRenewed.invitation.created_by_type, "user");
  assert.equal(memberRenewed.invitation.last_issued_by, customer.id); assert.equal(memberRenewed.invitation.last_issued_by_type, "customer"); assert.equal(memberRenewed.invitation.expires_in_hours, 6);
  const memberRevoked = await svc.changeCompanyTeamInvitation(approved.company.id, merchantIssued.invitation.id, "revoke", customer.id);
  assert.equal(memberRevoked.invitation.revoked_by, customer.id); assert.equal(memberRevoked.invitation.revoked_by_type, "customer"); assert(memberRevoked.invitation.revoked_at);
  record("merchant_invitation_member_renew_and_revoke_persist_member_attribution_with_original_merchant_retained");
  writeFileSync(process.env.ADMISSION_RECEIPT!, JSON.stringify({ status: "passed", candidate_kind: process.env.CORE_ADMISSION_SOURCE_OVERLAY_SHA256 ? "private_source_overlay" : "installed_archive", source_overlay_sha256: process.env.CORE_ADMISSION_SOURCE_OVERLAY_SHA256 || null, checks, migration_contract, fault_trigger_and_function_removed: faultCleanupComplete, scope: "Actual candidate native service + fresh PostgreSQL; no HTTP middleware/auth/UI, no email sent", customer_ids: [customer.id, foreign.id, faultCustomer.id], company_id: approved.company.id }, null, 2));
}
