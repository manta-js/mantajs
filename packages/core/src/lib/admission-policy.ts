import { INVITATION_ISSUANCE_PAUSED_MESSAGE } from "./invitation-error-contract";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { MedusaError } from "@medusajs/framework/utils";
export const normalizeInvitationEmail = (email: string) => email.trim().toLowerCase();
export const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
export function invitationToken() {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: tokenHash(token) };
}
export function admissionFingerprint(data: { legal_name: string; country_code: string; vat_number?: string | null }) {
  const identity = data.vat_number?.replace(/\s/g, "").toLowerCase() || data.legal_name.trim().replace(/\s+/g, " ").toLowerCase();
  return tokenHash(`${data.country_code.toLowerCase()}:${identity}`);
}
export function assertInvitationAcceptance(invitation: any, token: string, email: string, now = Date.now()) {
  const hash = Buffer.from(tokenHash(token));
  const expected = Buffer.from(invitation.token_hash);
  if (hash.length !== expected.length || !timingSafeEqual(hash, expected))
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Invitation not found");
  if (invitation.status !== "pending" || new Date(invitation.expires_at).getTime() <= now)
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Invitation expired, revoked or already accepted");
  if (normalizeInvitationEmail(email) !== normalizeInvitationEmail(invitation.email))
    throw new MedusaError(MedusaError.Types.FORBIDDEN, "Sign in with the invited email address");
}
export function publicInvitation(row: any) {
  const { token_hash: _hash, ...visible } = row;
  return { ...visible, status: row.status === "pending" && new Date(row.expires_at).getTime() <= Date.now() ? "expired" : row.status };
}
export function publicAdmission(row: any) {
  const { fingerprint: _fingerprint, reviewed_by: _actor, ...visible } = row;
  return visible;
}

export type RegistrationMode = "review" | "immediate" | "invitation_only";
export type AdmissionSettings = {
  registration_mode: RegistrationMode;
  invitations_enabled: boolean;
  /** Legacy name: email delivery only, never the invitation or access switch. */
  enabled: boolean;
  accept_url: string | null;
};
export function validateAdmissionSettings(input: AdmissionSettings, allowMissingDeliveryUrl = false): AdmissionSettings {
  if (!["review", "immediate", "invitation_only"].includes(input.registration_mode) || typeof input.invitations_enabled !== "boolean" || typeof input.enabled !== "boolean")
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invalid admission settings");
  if (input.accept_url !== null) {
    if (typeof input.accept_url !== "string" || input.accept_url.length > 2048) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invalid acceptance URL");
    let url: URL;
    try { url = new URL(input.accept_url); } catch { throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invalid acceptance URL"); }
    if (url.username || url.password || url.search || url.hash || !(url.protocol === "https:" || url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)))
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Use an HTTPS invitation URL without query, fragment or credentials; HTTP is allowed only on loopback");
  }
  if (input.enabled && !input.accept_url && !allowMissingDeliveryUrl) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Configure an invitation acceptance URL before enabling notifications");
  // Whitelist the persisted fields; privileged callers cannot overwrite id or metadata.
  return { registration_mode: input.registration_mode, invitations_enabled: input.invitations_enabled, enabled: input.enabled, accept_url: input.accept_url };
}
export function admissionSettingsValue(row: Partial<AdmissionSettings> | null | undefined) {
  return { ...validateAdmissionSettings({ registration_mode: row?.registration_mode ?? "review", invitations_enabled: row?.invitations_enabled ?? true, enabled: row?.enabled ?? false, accept_url: row?.accept_url ?? null }), channel: "email" as const };
}
export function assertInvitationIssuance(settings: AdmissionSettings) {
  validateAdmissionSettings(settings, true);
  if (!settings.invitations_enabled || !settings.accept_url)
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, INVITATION_ISSUANCE_PAUSED_MESSAGE);
}

/** A verified native bearer identifies the AuthIdentity; only its stored single
 * emailpass entity_id is authoritative here. Other providers need native linking. */
export function claimIdentityEmail(identity: { id?: string; app_metadata?: Record<string, unknown> | null; provider_identities?: { provider: string; entity_id: string }[] }, authProvider: string): string {
  if (!identity?.id || identity.app_metadata?.customer_id)
    throw new MedusaError(MedusaError.Types.CONFLICT, "This identity already has a Customer account; sign in again instead");
  const providers = identity.provider_identities ?? [];
  if (authProvider !== "emailpass" || providers.length !== 1 || providers[0].provider !== "emailpass")
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Invitation account claim supports one native emailpass identity; use the application's native account linking flow for other providers");
  const email = normalizeInvitationEmail(providers[0].entity_id ?? "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
    throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "The native identity has no usable email address");
  return email;
}
