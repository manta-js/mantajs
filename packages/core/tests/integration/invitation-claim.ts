import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { randomUUID, createHash } from "node:crypto";
import { createRequire } from "node:module";
import path from "node:path";
import { Modules, ContainerRegistrationKeys } from "@medusajs/framework/utils";
const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
/** Native module/PG claim recipe. HTTP JWT and provider authentication are
 * qualified separately; synthetic native Auth identities carry no password. */
export default async function ({ container }: any) {
  assert(readFileSync("/proc/self/cgroup", "utf8").includes("factory-jobs.slice"));
  assert.equal(process.env.MANTA_ADMISSION_TEST, "1");
  const sourceCommit=process.env.QA_BACKEND_SOURCE;assert.match(sourceCommit??"",/^[a-f0-9]{40}$/, "QA_BACKEND_SOURCE must identify the exact installed candidate before fixture writes");
  const db = container.resolve(ContainerRegistrationKeys.PG_CONNECTION);
  assert.equal((await db.raw("select current_database() as name")).rows[0].name, "medusa_admission_test");
  const require = createRequire(path.join(process.cwd(), "package.json"));
  const { claimCompanyInvitationWorkflow } = require("@mantajs/core/workflows/claim-company-invitation");
  const customers = container.resolve(Modules.CUSTOMER), auth = container.resolve(Modules.AUTH), svc = container.resolve("b2b_core");
  const key = randomUUID(), checks: string[] = [];
  const record = (check: string) => {
    checks.push(check);
    if (process.env.INVITATION_CLAIM_RECEIPT) writeFileSync(path.join(path.dirname(process.env.INVITATION_CLAIM_RECEIPT), "INVITATION_CLAIM_PROGRESS.json"), JSON.stringify({ status: "in_progress", checks }, null, 2));
  };
  await svc.saveAdmissionSettings({ registration_mode: "review", invitations_enabled: true, enabled: false, accept_url: "https://shop.example.test/accept" });
  const company = await svc.createCompanyWithBilling({ name: `Claim ${key}`, slug: `claim-${key}`, currency_code: "eur" });
  const [guest] = await customers.createCustomers([{ email: `guest-claim-${key}@example.test`, first_name:"Historical", last_name:"Guest", metadata:{historical_reference:"preserved"} }]);
  const identity = await auth.createAuthIdentities({ provider_identities: [{ provider: "emailpass", entity_id: guest.email }] });
  const invitation = await svc.issueCompanyInvitation(company.id, guest.email, "synthetic-global-user", 72);
  const input = { token_hash: tokenHash(invitation.token), auth_identity_id: identity.id, auth_provider: "emailpass" };
  const results = await Promise.allSettled([claimCompanyInvitationWorkflow(container).run({ input }), claimCompanyInvitationWorkflow(container).run({ input })]);
  assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
  assert.equal((await customers.listCustomers({ email: guest.email })).length, 2);
  const originalGuest=await customers.retrieveCustomer(guest.id);
  assert.equal(originalGuest.has_account,false);assert.equal(originalGuest.first_name,"Historical");assert.equal(originalGuest.last_name,"Guest");assert.equal(originalGuest.metadata.historical_reference,"preserved");
  const boundId=(await auth.retrieveAuthIdentity(identity.id)).app_metadata.customer_id;
  assert.notEqual(boundId,guest.id);assert.equal((await customers.retrieveCustomer(boundId)).has_account,true);
  assert.equal((await svc.listBuyers({company_id:company.id,customer_id:boundId})).length,0);
  assert.equal((await svc.retrieveCompanyInvitation(invitation.invitation.id)).status, "pending");
  assert.equal((await svc.listBuyers({ company_id: company.id, customer_id: guest.id })).length, 0);
  record("concurrent_claim_creates_distinct_account_preserves_guest_and_has_no_membership");
  const newEmail = `new-claim-${key}@example.test`;
  const newIdentity = await auth.createAuthIdentities({ provider_identities: [{ provider: "emailpass", entity_id: newEmail }] });
  const newInvitation = await svc.issueCompanyInvitation(company.id, newEmail, "synthetic-global-user", 72);
  const { result: created } = await claimCompanyInvitationWorkflow(container).run({ input: { token_hash: tokenHash(newInvitation.token), auth_identity_id: newIdentity.id, auth_provider: "emailpass" } });
  assert.equal(created.customer.email, newEmail);
  assert.equal((await customers.listCustomers({ email: newEmail })).length, 1);
  assert.equal((await auth.retrieveAuthIdentity(newIdentity.id)).app_metadata.customer_id, created.customer.id);
  record("new_recipient_uses_native_create_customer_account_and_binding");
  const [preGranted] = await customers.createCustomers([{ email: `pregranted-claim-${key}@example.test` }]);
  const previousBuyer = await svc.grantBuyer(company.id, preGranted.id, { actor: { type: "user", id: "synthetic-global-user" }, origin: "admin" });
  const preGrantedIdentity = await auth.createAuthIdentities({ provider_identities: [{ provider: "emailpass", entity_id: preGranted.email }] });
  const preGrantedInvitation = await svc.issueCompanyInvitation(company.id, preGranted.email, "synthetic-global-user", 72);
  const {result:claimedPreGranted}=await claimCompanyInvitationWorkflow(container).run({ input: { token_hash: tokenHash(preGrantedInvitation.token), auth_identity_id: preGrantedIdentity.id, auth_provider: "emailpass" } });
  const sameBuyer = await svc.listBuyers({ company_id: company.id, customer_id: preGranted.id });
  assert.equal(sameBuyer.length, 1); assert.equal(sameBuyer[0].id, previousBuyer.id); assert.equal(sameBuyer[0].active, true);
  assert.equal((await svc.retrieveCompanyInvitation(preGrantedInvitation.invitation.id)).status, "pending");
  assert.notEqual(claimedPreGranted.customer.id,preGranted.id);
  assert.equal((await svc.listBuyers({company_id:company.id,customer_id:claimedPreGranted.customer.id})).length,0);
  assert.equal((await customers.retrieveCustomer(preGranted.id)).has_account,false);
  record("claim_preserves_historical_guest_membership_without_associating_new_native_account");
  // Native auth metadata failure removes only the newly created account.
  const [faultGuest] = await customers.createCustomers([{ email: `fault-claim-${key}@example.test` }]);
  const faultIdentity = await auth.createAuthIdentities({ provider_identities: [{ provider: "emailpass", entity_id: faultGuest.email }] });
  const faultInvitation = await svc.issueCompanyInvitation(company.id, faultGuest.email, "synthetic-global-user", 72);
  const fn = `claim_fault_${key.replace(/-/g, "")}`, trigger = `claim_trigger_${key.replace(/-/g, "")}`;
  assert.match(faultIdentity.id, /^[A-Za-z0-9_-]+$/);
  try {
    await db.raw(`create function "${fn}"() returns trigger language plpgsql as $$ begin raise exception 'claim_fixture_metadata_fault'; end $$`);
    await db.raw(`create trigger "${trigger}" before update on auth_identity for each row when (NEW.id = '${faultIdentity.id}' and NEW.app_metadata->>'customer_id' is not null) execute function "${fn}"()`);
    await assert.rejects(claimCompanyInvitationWorkflow(container).run({ input: { token_hash: tokenHash(faultInvitation.token), auth_identity_id: faultIdentity.id, auth_provider: "emailpass" } }));
    assert.equal((await customers.retrieveCustomer(faultGuest.id)).has_account, false);
    assert.equal((await auth.retrieveAuthIdentity(faultIdentity.id)).app_metadata?.customer_id, undefined);
    assert.equal((await svc.retrieveCompanyInvitation(faultInvitation.invitation.id)).status, "pending");
    assert.equal((await customers.listCustomers({email:faultGuest.email})).length,1);
    record("native_auth_metadata_fault_removes_new_account_and_preserves_guest_and_invitation");
  } finally {
    try { await db.raw(`drop trigger if exists "${trigger}" on auth_identity`); }
    finally { await db.raw(`drop function if exists "${fn}"()`); }
  }
  // Inject the state of a native metadata writer winning after our binding.
  // Ownership-aware compensation must keep that other Customer and key intact.
  const [raceGuest, otherCustomer] = await customers.createCustomers([{ email: `race-claim-${key}@example.test` }, { email: `other-claim-${key}@example.test`, has_account: true }]);
  const raceIdentity = await auth.createAuthIdentities({ provider_identities: [{ provider: "emailpass", entity_id: raceGuest.email }] });
  const raceInvitation = await svc.issueCompanyInvitation(company.id, raceGuest.email, "synthetic-global-user", 72);
  const raceFn = `claim_race_${key.replace(/-/g, "")}`, raceTrigger = `claim_race_trigger_${key.replace(/-/g, "")}`;
  for (const id of [raceIdentity.id, raceGuest.id, otherCustomer.id]) assert.match(id, /^[A-Za-z0-9_-]+$/);
  try {
    await db.raw(`create function "${raceFn}"() returns trigger language plpgsql as $$ begin
      update auth_identity set app_metadata = jsonb_set(app_metadata, '{customer_id}', to_jsonb('${otherCustomer.id}'::text)) || '{"concurrent_note":"preserved"}'::jsonb where id = NEW.id;
      return NEW;
    end $$`);
    await db.raw(`create trigger "${raceTrigger}" after update on auth_identity for each row when (NEW.id = '${raceIdentity.id}' and NEW.app_metadata->>'customer_id' is not null and NEW.app_metadata->>'customer_id' <> '${otherCustomer.id}') execute function "${raceFn}"()`);
    await assert.rejects(claimCompanyInvitationWorkflow(container).run({ input: { token_hash: tokenHash(raceInvitation.token), auth_identity_id: raceIdentity.id, auth_provider: "emailpass" } }));
    const afterRace = await auth.retrieveAuthIdentity(raceIdentity.id);
    assert.equal(afterRace.app_metadata.customer_id, otherCustomer.id);
    assert.equal(afterRace.app_metadata.concurrent_note, "preserved");
    assert.equal((await customers.retrieveCustomer(raceGuest.id)).has_account, false);
    assert.equal((await svc.retrieveCompanyInvitation(raceInvitation.invitation.id)).status, "pending");
    record("native_compensation_preserves_other_customer_binding_and_concurrent_metadata");
  } finally {
    try { await db.raw(`drop trigger if exists "${raceTrigger}" on auth_identity`); }
    finally { await db.raw(`drop function if exists "${raceFn}"()`); }
  }
  // Private qualification extension: force a late parent failure only after
  // the native Auth binding committed, then verify real JSON key deletion.
  const lateOwnershipProofs: Record<string, unknown>[] = [];
  for (const kind of ["guest", "new"] as const) {
    await svc.updateCompany(company.id, { status: "active" });
    const email = `late-${kind}-claim-${key}@example.test`;
    const existing = kind === "guest" ? (await customers.createCustomers([{ email }]))[0] : null;
    const lateIdentity = await auth.createAuthIdentities({ provider_identities: [{ provider: "emailpass", entity_id: email }] });
    await auth.updateAuthIdentities({ id: lateIdentity.id, app_metadata: { fixture_note: "preserved" } });
    const lateInvitation = await svc.issueCompanyInvitation(company.id, email, "synthetic-global-user", 72);
    const suffix = `${kind}_${key.replace(/-/g, "")}`;
    const probe = `claim_late_probe_${suffix}`, fn = `claim_late_fn_${suffix}`, trigger = `claim_late_trg_${suffix}`;
    for (const name of [probe, fn, trigger]) assert.match(name, /^[a-z0-9_]{1,63}$/);
    for (const id of [lateIdentity.id, company.id]) assert.match(id, /^[A-Za-z0-9_-]+$/);
    try {
      await db.raw(`create table "${probe}" (customer_id text primary key, binding_observed_at timestamptz not null default clock_timestamp())`);
      await db.raw(`create function "${fn}"() returns trigger language plpgsql as $$ begin
        insert into "${probe}" (customer_id) values (NEW.app_metadata->>'customer_id') on conflict do nothing;
        update b2b_company set status = 'suspended' where id = '${company.id}';
        return NEW;
      end $$`);
      await db.raw(`create trigger "${trigger}" after update on auth_identity for each row when (NEW.id = '${lateIdentity.id}' and NEW.app_metadata->>'customer_id' is not null) execute function "${fn}"()`);
      await assert.rejects(claimCompanyInvitationWorkflow(container).run({ input: { token_hash: tokenHash(lateInvitation.token), auth_identity_id: lateIdentity.id, auth_provider: "emailpass" } }), (error: any) => { assert.match(error.message, /Company is suspended/); return true; });
      const observed = (await db.raw(`select customer_id from "${probe}"`)).rows;
      assert.equal(observed.length, 1, "The late fault must follow a committed native Customer binding");
      const customerId = observed[0].customer_id;
      assert.match(customerId, /^cus_[A-Za-z0-9_-]+$/);
      if (existing) assert.notEqual(customerId, existing.id);
      const physicalIdentity = (await db.raw("select app_metadata from auth_identity where id = ?", [lateIdentity.id])).rows[0];
      assert.equal(Object.prototype.hasOwnProperty.call(physicalIdentity.app_metadata ?? {}, "customer_id"), false, "Native compensation must physically remove customer_id, not merge it back or set null");
      assert.equal(physicalIdentity.app_metadata.fixture_note, "preserved");
      const publicIdentity = await auth.retrieveAuthIdentity(lateIdentity.id);
      assert.equal(Object.prototype.hasOwnProperty.call(publicIdentity.app_metadata ?? {}, "customer_id"), false);
      const physicalCustomer = (await db.raw("select id, has_account, deleted_at from customer where id = ?", [customerId])).rows;
      assert.equal(physicalCustomer.length,0,"Only the newly created native account is removed after the parent late fault");
      if(existing){const kept=await customers.retrieveCustomer(existing.id);assert.equal(kept.has_account,false);assert.equal(kept.email,email);}
      assert.equal((await svc.retrieveCompanyInvitation(lateInvitation.invitation.id)).status, "pending");
      assert.equal((await svc.listBuyers({ company_id: company.id, customer_id: customerId })).length, 0);
      lateOwnershipProofs.push({ kind, native_binding_committed_before_failure: true, physical_customer_id_key_absent: true, unrelated_metadata_preserved: true, original_guest_unchanged: kind === "guest", new_customer_physically_removed: true, invitation_pending: true, buyer_created_or_reactivated: false });
      record(`native_${kind}_late_parent_fault_removes_new_account_and_preserves_guest`);
    } finally {
      try { await db.raw(`drop trigger if exists "${trigger}" on auth_identity`); }
      finally { try { await db.raw(`drop function if exists "${fn}"()`); } finally { await db.raw(`drop table if exists "${probe}"`); } }
      await svc.updateCompany(company.id, { status: "active" });
    }
  }
  if (process.env.INVITATION_CLAIM_RECEIPT) writeFileSync(path.join(path.dirname(process.env.INVITATION_CLAIM_RECEIPT), "INVITATION_CLAIM_LATE_OWNERSHIP.json"), JSON.stringify({ status: "passed", build_commit: sourceCommit, scope: "Actual installed candidate: distinct native account, untouched same-email Guest, owned binding and newly created account compensation", proofs: lateOwnershipProofs }, null, 2));
  if (process.env.INVITATION_CLAIM_RECEIPT) writeFileSync(process.env.INVITATION_CLAIM_RECEIPT, JSON.stringify({ status: "passed", source_commit: sourceCommit, checks, scope: "Native Auth/Customer/workflows/PostgreSQL; synthetic identities, no HTTP JWT or password authentication and no email sent" }, null, 2));
}
