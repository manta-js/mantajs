import assert from "node:assert/strict";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import path from "node:path";
import { ContainerRegistrationKeys, MedusaContextType, Modules } from "@medusajs/framework/utils";

/** Phase 2: the same database after installing the new archive and executing
 * native medusa db:migrate. This test never fabricates or replays migration SQL. */
export default async function ({ container }: any) {
  assert(readFileSync("/proc/self/cgroup", "utf8").includes("factory-jobs.slice"));
  assert.equal(process.env.MANTA_ADMISSION_UPGRADE_TEST, "1");
  const url = new URL(process.env.DATABASE_URL!);
  assert.equal(url.hostname, "127.0.0.1"); assert.equal(url.pathname, "/medusa_admission_upgrade_test");
  const stateFile = process.env.ADMISSION_UPGRADE_STATE; assert(stateFile);
  assert.equal(statSync(stateFile).mode & 0o077, 0, "Private upgrade fixture credentials must not be group/world-readable");
  const state = JSON.parse(readFileSync(stateFile, "utf8")); assert.equal(state.schema_version, 1);
  for (const token of [state.revoked_token, state.active_token]) assert(typeof token === "string" && /^[A-Za-z0-9_-]{43}$/.test(token), "Invalid private fixture credential");
  const db = container.resolve(ContainerRegistrationKeys.PG_CONNECTION);
  assert.equal((await db.raw("select current_database() as name")).rows[0].name, "medusa_admission_upgrade_test");
  const svc = container.resolve("b2b_core"), customers = container.resolve(Modules.CUSTOMER), auth = container.resolve(Modules.AUTH);
  const checks: string[] = [];
  const buyers = (await db.raw("select id, active, revoked_at, updated_at from b2b_buyer where id in (?, ?, ?)", [state.revoked_buyer_id, state.active_buyer_id, state.no_invitation_buyer_id])).rows;
  const revokedBuyer = buyers.find((row: any) => row.id === state.revoked_buyer_id), activeBuyer = buyers.find((row: any) => row.id === state.active_buyer_id), noInvitationBuyer = buyers.find((row: any) => row.id === state.no_invitation_buyer_id);
  assert.equal(revokedBuyer.active, false); assert.equal(activeBuyer.active, true); assert.equal(noInvitationBuyer.active, false);
  assert(revokedBuyer.revoked_at && noInvitationBuyer.revoked_at, "Every legacy inactive Buyer needs a fail-closed cutoff after migration");
  assert.equal(new Date(revokedBuyer.revoked_at).getTime(), new Date(noInvitationBuyer.revoked_at).getTime());
  assert(new Date(revokedBuyer.revoked_at).getTime() >= new Date(state.cutoff_lower_bound).getTime(), "Cutoff must be migration time, not historical updated_at");
  assert(new Date(revokedBuyer.revoked_at).getTime() > new Date(revokedBuyer.updated_at).getTime());
  assert.equal(activeBuyer.revoked_at, null);
  checks.push("migration_time_backfilled_for_all_inactive_buyers_only_without_rewriting_status_or_updated_at");
  const invitation = await svc.retrieveCompanyInvitation(state.revoked_invitation_id);
  assert.equal(invitation.status, "pending");
  assert.equal(invitation.created_by, "synthetic-global-user");
  for (const field of ["created_by_type", "last_issued_by", "last_issued_by_type", "revoked_by", "revoked_by_type", "revoked_at"]) assert.equal(invitation[field], null, `Legacy ${field} must stay unknown`);
  assert.equal(invitation.expires_in_hours, 168, "Native migration retains the legacy chosen lifetime");
  checks.push("legacy_invitation_audit_is_unknown_instead_of_fabricated_and_lifetime_is_retained");
  assert.equal(new Date(invitation.token_issued_at).getTime(), new Date(invitation.created_at).getTime());
  const revokedCustomer = await customers.retrieveCustomer(state.revoked_customer_id);
  await assert.rejects(svc.acceptCompanyInvitation(state.revoked_token, revokedCustomer), (error: any) => { assert.match(error.message, /predates access revocation/); return true; });
  assert.equal((await svc.listBuyers({ company_id: state.company_id, customer_id: revokedCustomer.id }))[0].active, false);
  assert.equal((await svc.retrieveCompanyInvitation(state.revoked_invitation_id)).status, "pending");
  checks.push("legacy_pending_token_cannot_reactivate_historically_inactive_buyer");
  const require = createRequire(path.join(process.cwd(), "package.json"));
  const { claimCompanyInvitationWorkflow } = require("@mantajs/core/workflows/claim-company-invitation");
  const identity = await auth.createAuthIdentities({ provider_identities: [{ provider: "emailpass", entity_id: revokedCustomer.email }] });
  await assert.rejects(claimCompanyInvitationWorkflow(container).run({ input: { token_hash: createHash("sha256").update(state.revoked_token).digest("hex"), auth_identity_id: identity.id, auth_provider: "emailpass" } }), (error: any) => { assert.match(error.message, /predates access revocation/); return true; });
  assert.equal((await customers.retrieveCustomer(revokedCustomer.id)).has_account, false);
  assert.equal((await auth.retrieveAuthIdentity(identity.id)).app_metadata?.customer_id, undefined);
  checks.push("legacy_token_cannot_claim_guest_identity_before_explicit_merchant_reauthorization");
  const activeCustomer = await customers.retrieveCustomer(state.active_customer_id);
  const activeAccepted = await svc.acceptCompanyInvitation(state.active_token, activeCustomer);
  assert.equal(activeAccepted.buyer.id, state.active_buyer_id); assert.equal(activeAccepted.buyer.active, true);
  assert.equal((await svc.retrieveCompanyInvitation(state.active_invitation_id)).status, "accepted");
  checks.push("active_buyers_and_their_earlier_pending_invitations_remain_usable");
  await svc.saveAdmissionSettings({ registration_mode: "review", invitations_enabled: true, enabled: false, accept_url: "https://shop.example.test/accept" });
  const rotated = await svc.changeCompanyInvitation(state.revoked_invitation_id, "retry", "upgrade-merchant");
  assert(rotated.token !== state.revoked_token, "Rotation must issue a new secret");
  assert.equal(rotated.invitation.created_by, "synthetic-global-user");
  assert.equal(rotated.invitation.created_by_type, null);
  assert.equal(rotated.invitation.last_issued_by, "upgrade-merchant");
  assert.equal(rotated.invitation.last_issued_by_type, "user");
  assert.equal(rotated.invitation.expires_in_hours, 168);
  assert.equal(+new Date(rotated.invitation.expires_at) - +new Date(rotated.invitation.token_issued_at), 168 * 3600000);
  assert(new Date(rotated.invitation.token_issued_at).getTime() > new Date(revokedBuyer.revoked_at).getTime());
  const reauthorized = await svc.acceptCompanyInvitation(rotated.token, revokedCustomer);
  assert.equal(reauthorized.buyer.id, state.revoked_buyer_id); assert.equal(reauthorized.buyer.active, true);
  const after = (await db.raw("select revoked_at from b2b_buyer where id = ?", [state.revoked_buyer_id])).rows[0];
  assert.equal(new Date(after.revoked_at).getTime(), new Date(revokedBuyer.revoked_at).getTime());
  checks.push("post_upgrade_merchant_rotation_reauthorizes_same_buyer_and_preserves_cutoff_history");
  // Independent post-upgrade fixture: native command concurrency must not
  // produce two live links for one Company/email. Legacy controls above are
  // preserved; only this new Company is aged via the native model update API.
  const invariantKey = randomUUID();
  const invariantCompany = await svc.createCompanyWithBilling({ name: `Invitation invariant ${invariantKey}`, slug: `invariant-${invariantKey}`, currency_code: "eur" });
  const manager = await svc.grantBuyer(invariantCompany.id, activeCustomer.id, {
    __type: MedusaContextType, actor: { type: "user", id: "invariant-merchant" }, origin: "admin", buyer_role: "admin",
  });
  assert.equal(manager.role, "admin");
  const ageInvitation = async (id: string) => svc.updateCompanyInvitations({ id, expires_at: new Date(0) });
  const listLive = async (email: string) => (await svc.listCompanyInvitations({ company_id: invariantCompany.id, email }, { take: null }))
    .filter((row: any) => row.status === "pending" && +new Date(row.expires_at) > Date.now());
  const conflict = (error: any) => error.type === "conflict";
  const serialEmail = `replaced-${invariantKey}@example.test`;
  const original = await svc.issueCompanyInvitation(invariantCompany.id, serialEmail, "initial-merchant", 24);
  assert.equal(original.invitation.role, "member");
  await ageInvitation(original.invitation.id);
  const replacement = await svc.issueCompanyInvitation(invariantCompany.id, serialEmail, "new-merchant", 6);
  const snapshot = (row: any) => ({ status: row.status, token_hash: row.token_hash, token_issued_at: +new Date(row.token_issued_at), expires_at: +new Date(row.expires_at), created_by: row.created_by, created_by_type: row.created_by_type, last_issued_by: row.last_issued_by, last_issued_by_type: row.last_issued_by_type, expires_in_hours: row.expires_in_hours });
  const oldSnapshot = snapshot(await svc.retrieveCompanyInvitation(original.invitation.id));
  const newSnapshot = snapshot(await svc.retrieveCompanyInvitation(replacement.invitation.id));
  assert.equal(oldSnapshot.status, "expired");
  await assert.rejects(svc.changeCompanyInvitation(original.invitation.id, "retry", "invariant-merchant"), conflict);
  await assert.rejects(svc.changeCompanyTeamInvitation(invariantCompany.id, original.invitation.id, "retry", activeCustomer.id), conflict);
  assert.deepEqual(snapshot(await svc.retrieveCompanyInvitation(original.invitation.id)), oldSnapshot);
  assert.deepEqual(snapshot(await svc.retrieveCompanyInvitation(replacement.invitation.id)), newSnapshot);
  assert.equal((await listLive(serialEmail)).length, 1);
  checks.push("replaced_expired_invitation_cannot_renew_from_admin_or_member_and_preserves_both_links_audit");
  for (const first of ["create", "renew"] as const) {
    const raceEmail = `${first}-renew-race-${invariantKey}@example.test`;
    const old = await svc.issueCompanyInvitation(invariantCompany.id, raceEmail, "initial-merchant", 24);
    await ageInvitation(old.invitation.id);
    const createCommand = () => svc.issueCompanyInvitation(invariantCompany.id, raceEmail, "race-merchant", 6);
    const renewCommand = () => first === "create"
      ? svc.changeCompanyInvitation(old.invitation.id, "retry", "race-merchant")
      : svc.changeCompanyTeamInvitation(invariantCompany.id, old.invitation.id, "retry", activeCustomer.id);
    const operations = first === "create" ? [createCommand, renewCommand] : [renewCommand, createCommand];
    const results = await Promise.allSettled(operations.map(operation => operation()));
    assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
    const rejected = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");
    assert.equal(rejected.length, 1); assert.equal(rejected[0].reason.type, "conflict");
    const links = await listLive(raceEmail); assert.equal(links.length, 1);
    assert.equal(links[0].expires_in_hours, links[0].id === old.invitation.id ? 24 : 6);
    assert.equal(+new Date(links[0].expires_at) - +new Date(links[0].token_issued_at), links[0].expires_in_hours * 3600000);
    checks.push(`parallel_${first}_and_${first === "create" ? "renew" : "create"}_commands_leave_one_valid_pending_invitation`);
  }
  const doubleEmail = `double-renew-${invariantKey}@example.test`;
  const firstExpired = await svc.issueCompanyInvitation(invariantCompany.id, doubleEmail, "initial-merchant", 24);
  await ageInvitation(firstExpired.invitation.id);
  const secondExpired = await svc.issueCompanyInvitation(invariantCompany.id, doubleEmail, "initial-merchant", 6);
  await ageInvitation(secondExpired.invitation.id);
  const doubleRenew = await Promise.allSettled([
    svc.changeCompanyInvitation(firstExpired.invitation.id, "retry", "race-merchant"),
    svc.changeCompanyTeamInvitation(invariantCompany.id, secondExpired.invitation.id, "retry", activeCustomer.id),
  ]);
  assert.equal(doubleRenew.filter(result => result.status === "fulfilled").length, 1);
  const doubleRejected = doubleRenew.filter((result): result is PromiseRejectedResult => result.status === "rejected");
  assert.equal(doubleRejected.length, 1); assert.equal(doubleRejected[0].reason.type, "conflict");
  assert.equal((await listLive(doubleEmail)).length, 1);
  checks.push("parallel_merchant_and_member_renewal_of_two_expired_links_leave_one_valid_pending_invitation");
  if (process.env.ADMISSION_UPGRADE_RECEIPT) writeFileSync(process.env.ADMISSION_UPGRADE_RECEIPT, JSON.stringify({ status: "passed", checks, scope: "Real legacy-to-candidate native migration, Core/Customer/Auth/PostgreSQL; synthetic native identities, no HTTP JWT/browser/provider or external email qualification." }, null, 2));
}
