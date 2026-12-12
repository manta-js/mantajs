import { MedusaError } from "@medusajs/framework/utils";
import { validateAdmissionSettings, type AdmissionSettings } from "./admission-policy";
export const INVITATION_ACCEPT_URL_ENV = "MANTA_INVITATION_ACCEPT_URL";
export type EffectiveAdmissionSettings = AdmissionSettings & { channel: "email"; accept_url_source: "env" | "database" | "unset"; accept_url_readonly: true };
/** Empty optional ENV means unset. A nonempty invalid ENV never falls back to
 * a seemingly working legacy DB URL. No token, signing key or URL is invented. */
const configuredEnv = (value: string | undefined) => value?.trim() || null;
const defaults = (row: Partial<AdmissionSettings> | null | undefined): AdmissionSettings => ({ registration_mode: row?.registration_mode ?? "review", invitations_enabled: row?.invitations_enabled ?? true, enabled: row?.enabled ?? false, accept_url: row?.accept_url ?? null });
export function effectiveAdmissionSettings(row: Partial<AdmissionSettings> | null | undefined, environment = process.env.MANTA_INVITATION_ACCEPT_URL): EffectiveAdmissionSettings {
  const stored = defaults(row), env = configuredEnv(environment);
  const effective = validateAdmissionSettings({ ...stored, accept_url: env ?? stored.accept_url }, true);
  return { ...effective, channel: "email", accept_url_source: env ? "env" : stored.accept_url ? "database" : "unset", accept_url_readonly: true };
}
/** Business writes keep the legacy DB URL byte-for-byte when ENV owns the URL.
 * Old clients may round-trip either legacy/effective value; neither copies ENV
 * into storage. An attempted different override is rejected explicitly. */
export function admissionSettingsWrite(existing: Partial<AdmissionSettings> | null | undefined, input: Partial<AdmissionSettings>, environment = process.env.MANTA_INVITATION_ACCEPT_URL): AdmissionSettings {
  const stored = defaults(existing), env = configuredEnv(environment);
  if (env) {
    effectiveAdmissionSettings(stored, env);
    if (input.accept_url !== undefined && input.accept_url !== stored.accept_url && input.accept_url !== env)
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "The customer account page is managed by MANTA_INVITATION_ACCEPT_URL");
  }
  const next: AdmissionSettings = {
    registration_mode: input.registration_mode === undefined ? stored.registration_mode : input.registration_mode,
    invitations_enabled: input.invitations_enabled === undefined ? stored.invitations_enabled : input.invitations_enabled,
    enabled: input.enabled === undefined ? stored.enabled : input.enabled,
    accept_url: env || input.accept_url === undefined ? stored.accept_url : input.accept_url,
  };
  const validated = validateAdmissionSettings(effectiveAdmissionSettings(next, environment));
  // Whitelist fields and restore only the explicitly retained legacy URL.
  return { ...validated, accept_url: next.accept_url };
}
