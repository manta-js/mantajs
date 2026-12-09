import { test } from "node:test";
import assert from "node:assert/strict";
import { invitationToken, assertInvitationAcceptance, admissionFingerprint } from "../src/lib/admission-policy";

test("invitation secret is random, hashed and never accepted after expiry, revocation or consumption", () => {
  const first = invitationToken(), second = invitationToken();
  assert.notEqual(first.token, second.token);
  assert.notEqual(first.token, first.hash);
  const invitation = { token_hash: first.hash, status: "pending", email: "buyer@example.test", expires_at: new Date(Date.now() + 10000) };
  assert.doesNotThrow(() => assertInvitationAcceptance(invitation, first.token, "BUYER@example.test"));
  assert.throws(() => assertInvitationAcceptance(invitation, second.token, invitation.email));
  assert.throws(() => assertInvitationAcceptance(invitation, first.token, "other@example.test"));
  for (const status of ["revoked", "accepted"]) assert.throws(() => assertInvitationAcceptance({ ...invitation, status }, first.token, invitation.email));
  assert.throws(() => assertInvitationAcceptance({ ...invitation, expires_at: new Date(0) }, first.token, invitation.email));
});
test("company duplicate fingerprint normalizes presentation but separates countries", () => {
  assert.equal(admissionFingerprint({legal_name:" Example  Ltd ",country_code:"fr",vat_number:" FR 123 "}), admissionFingerprint({legal_name:"Other spelling",country_code:"FR",vat_number:"fr123"}));
  assert.notEqual(admissionFingerprint({legal_name:"Example",country_code:"fr"}),admissionFingerprint({legal_name:"Example",country_code:"gb"}));
});

test("admission settings distinguish registration, issuance and email delivery", async () => {
  const policy = await import("../src/lib/admission-policy.ts");
  assert.deepEqual(policy.admissionSettingsValue(null), { registration_mode: "review", invitations_enabled: true, enabled: false, accept_url: null, channel: "email" });
  assert.throws(() => policy.assertInvitationIssuance({ registration_mode: "review", invitations_enabled: false, enabled: false, accept_url: "https://shop.example/accept" }));
  assert.throws(() => policy.assertInvitationIssuance({ registration_mode: "review", invitations_enabled: true, enabled: false, accept_url: null }));
  assert.doesNotThrow(() => policy.assertInvitationIssuance({ registration_mode: "review", invitations_enabled: true, enabled: false, accept_url: "https://shop.example/accept" }));
  assert.throws(() => policy.validateAdmissionSettings({ registration_mode: "immediate", invitations_enabled: true, enabled: false, accept_url: "javascript:alert(1)" }));
  assert.throws(() => policy.validateAdmissionSettings({ registration_mode: "forged", invitations_enabled: true, enabled: false, accept_url: null } as any));
  assert.deepEqual(policy.validateAdmissionSettings({ registration_mode: "review", invitations_enabled: false, enabled: false, accept_url: null, id: "forged", channel: "other" } as any), { registration_mode: "review", invitations_enabled: false, enabled: false, accept_url: null });
});

test("invitation claim derives email only from the single stored emailpass provider", async () => {
  const policy = await import("../src/lib/admission-policy.ts");
  const identity = { id: "auth", app_metadata: {}, provider_identities: [{ provider: "emailpass", entity_id: "BUYER@example.test", user_metadata: { email: "forged@example.test" } }] };
  assert.equal(policy.claimIdentityEmail(identity, "emailpass"), "buyer@example.test");
  for (const invalid of [{ ...identity, app_metadata: { customer_id: "other" } }, { ...identity, provider_identities: [] }, { ...identity, provider_identities: [...identity.provider_identities, { provider: "oauth", entity_id: "buyer@example.test" }] }]) assert.throws(() => policy.claimIdentityEmail(invalid, "emailpass"));
  assert.throws(() => policy.claimIdentityEmail(identity, "oauth"));
});
