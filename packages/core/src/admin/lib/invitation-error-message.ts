import { coreLabel } from "../i18n/core-labels";
import { INVITATION_ISSUANCE_PAUSED_MESSAGE, PENDING_INVITATION_CONFLICT_CODE, PENDING_INVITATION_CONFLICT_MESSAGE } from "../../lib/invitation-error-contract";

/** Prefer the stable HTTP code. SDK 2.23.1 exposes only message/status, so retain
 * the exact domain-message fallback; never classify a generic HTTP 409. */
export const invitationErrorMessage = (error: unknown): string => {
  const detail = error && typeof error === "object" ? error as { code?: unknown; message?: unknown } : undefined;
  const message = typeof error === "string" ? error : typeof detail?.message === "string" ? detail.message : String(error);
  if (message === INVITATION_ISSUANCE_PAUSED_MESSAGE) return coreLabel("Allow invitations in Company access settings. Your storefront integration must also connect the invitation page for new customers.");
  return detail?.code === PENDING_INVITATION_CONFLICT_CODE || message === PENDING_INVITATION_CONFLICT_MESSAGE
    ? coreLabel("A pending invitation is still valid for this company and email. Renew or revoke that invitation instead.")
    : message;
};
