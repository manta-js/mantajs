import type { MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { PENDING_INVITATION_CONFLICT_CODE, PENDING_INVITATION_CONFLICT_MESSAGE } from "./invitation-error-contract";

/** Medusa's default error handler replaces every CONFLICT code and message.
 * Preserve this specific invitation contract at its authenticated HTTP boundary;
 * all other failures continue through the native error handler unchanged. */
export function invitationConflictResponse(error: unknown, res: MedusaResponse) {
  if (!MedusaError.isMedusaError(error) || error.type !== MedusaError.Types.CONFLICT || error.message !== PENDING_INVITATION_CONFLICT_MESSAGE)
    throw error;
  return res.status(409).json({
    type: MedusaError.Types.CONFLICT,
    code: PENDING_INVITATION_CONFLICT_CODE,
    message: PENDING_INVITATION_CONFLICT_MESSAGE,
  });
}
