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
  const [guest] = await customers.createCustomers([{ email: `guest-claim-${key}@example.test` }]);
  const identity = await auth.createAuthIdentities({ provider_identities: [{ provider: "emailpass", entity_id: guest.email }] });
  const invitation = await svc.issueCompanyInvitation(company.id, guest.email, "synthetic-global-user", 72);
  const input = { token_hash: tokenHash(invitation.token), auth_identity_id: identity.id, auth_provider: "emailpass" };
  const results = await Promise.allSettled([claimCompanyInvitationWorkflow(container).run({ input }), claimCompanyInvitationWorkflow(container).run({ input })]);
  assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
  assert.equal((await customers.listCustomers({ email: guest.email })).length, 1);
  assert.equal((await customers.retrieveCustomer(guest.id)).has_account, true);
  assert.equal((await auth.retrieveAuthIdentity(identity.id)).app_metadata.customer_id, guest.id);
  assert.equal((await svc.retrieveCompanyInvitation(invitation.invitation.id)).status, "pending");
  assert.equal((await svc.listBuyers({ company_id: company.id, customer_id: guest.id })).length, 0);
  record("concurrent_guest_claim_reuses_customer_once_without_grant_or_token_consumption");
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
  await claimCompanyInvitationWorkflow(container).run({ input: { token_hash: tokenHash(preGrantedInvitation.token), auth_identity_id: preGrantedIdentity.id, auth_provider: "emailpass" } });
  const sameBuyer = await svc.listBuyers({ company_id: company.id, customer_id: preGranted.id });
  assert.equal(sameBuyer.length, 1); assert.equal(sameBuyer[0].id, previousBuyer.id); assert.equal(sameBuyer[0].active, true);
  assert.equal((await svc.retrieveCompanyInvitation(preGrantedInvitation.invitation.id)).status, "pending");
  record("claim_preserves_same_pregranted_buyer_without_creating_or_reactivating_membership");
  // Native auth metadata failure after guest activation must roll the flag back.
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
    record("native_auth_metadata_fault_compensates_guest_flag_and_preserves_invitation");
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
    await db.raw(`create trigger "${raceTrigger}" after update on auth_identity for each row when (NEW.id = '${raceIdentity.id}' and NEW.app_metadata->>'customer_id' = '${raceGuest.id}') execute function "${raceFn}"()`);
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
  if (process.env.INVITATION_CLAIM_RECEIPT) writeFileSync(process.env.INVITATION_CLAIM_RECEIPT, JSON.stringify({ status: "passed", checks, scope: "Native Auth/Customer/workflows/PostgreSQL; synthetic identities, no HTTP JWT or password authentication and no email sent" }, null, 2));
}
