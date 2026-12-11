import { api } from "./api";

export type DraftPublicationObservation = {
  draft_version: number;
  proposition: null | { id: string; revision: number; status: string; stage?: string; origin?: string; path?: string };
};

/** Publish only the exact draft/revision the merchant loaded, never a newer read. */
export async function publishObservedDraft(
  draftId: string,
  observed: DraftPublicationObservation,
) {
  if (
    !observed ||
    !Number.isSafeInteger(observed.draft_version) ||
    observed.draft_version < 1 ||
    (observed.proposition &&
      (!Number.isSafeInteger(observed.proposition.revision) ||
        observed.proposition.revision < 1))
  ) {
    throw new Error("Reload the draft before making it available.");
  }
  return api(
    `/admin/b2b/draft-orders/${encodeURIComponent(draftId)}/proposal`,
    "POST",
    {
      draft_version: observed.draft_version,
      ...(observed.proposition
        ? { revision: observed.proposition.revision }
        : {}),
    },
  );
}
