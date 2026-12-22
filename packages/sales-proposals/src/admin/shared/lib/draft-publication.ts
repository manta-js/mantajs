import { proposalError } from "./proposal-error";
import { api } from "./api";

export type DraftPublicationObservation = {
  draft_version: number;
  sales_proposal: null | { id: string; revision: number; status: string; stage?: string; origin?: string; path?: string };
};

/** Publish only the exact draft/revision the merchant loaded, never a newer read. */
export async function publishObservedDraft(
  draftId: string,
  observed: DraftPublicationObservation,
  message = "",
  expiresAt?: string | null,
  notify?: boolean,
) {
  if (
    !observed ||
    !Number.isSafeInteger(observed.draft_version) ||
    observed.draft_version < 1 ||
    (observed.sales_proposal &&
      (!Number.isSafeInteger(observed.sales_proposal.revision) ||
        observed.sales_proposal.revision < 1))
  ) {
    throw new Error(proposalError("reloadDraftBeforeSharing"));
  }
  return api(
    `/admin/b2b/sales-proposals`,
    "POST",
    {
      draft_order_id:draftId,
      ...(notify !== undefined ? { notify_email: notify } : {}),
      ...(message ? { message } : {}),
      ...(expiresAt !== undefined ? { expires_at: expiresAt } : {}),
      draft_version: observed.draft_version,
      ...(observed.sales_proposal
        ? { revision: observed.sales_proposal.revision }
        : {}),
    },
  );
}
