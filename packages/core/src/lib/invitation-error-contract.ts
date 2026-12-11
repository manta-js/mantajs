/** Stable HTTP identity for the pending-invitation invariant. The message also
 * survives Medusa SDK 2.23.1, whose FetchError discards extra JSON fields. */
export const PENDING_INVITATION_CONFLICT_CODE = "b2b_pending_invitation_exists";
export const PENDING_INVITATION_CONFLICT_MESSAGE = "A pending invitation already exists; retry or revoke it";
