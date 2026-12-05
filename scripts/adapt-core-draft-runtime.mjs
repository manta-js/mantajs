import { adaptNativeDraftDeletion } from "./native-draft-deletion.mjs";
import path from "node:path";
import { adaptNativeDraftPromotions } from "./native-draft-promotions.mjs";
import { adaptNativeActivityActorDisclosure } from "./native-activity-actor-disclosure.mjs";
import { adaptCoreDraftCustomerActions } from "./adapt-core-draft-customer-actions.mjs";
import { adaptReportedDraftMutationErrors } from "./adapt-reported-mutation-errors.mjs";
import { adaptNativeDraftEditInitiation } from "./native-draft-edit-initiation.mjs";
import { rewriteCoreDraftHooks } from "./adapt-core-draft-order.mjs";
import { adaptNativeDraftItemsSave } from "./native-draft-items-save.mjs";

/** Compose the public Core fixes with the guarded commercial finalization.
 * Promotion section hashes must inspect the untouched native sections first.
 * Its finalizer also replaces the promotion request with the Company draft hook,
 * preserving adaptCoreDraftPromotionRequest's behavior without rewriting twice.
 */
export function adaptCoreDraftRuntime(source, native, core) {
  let adapted = adaptNativeDraftPromotions(source);
  adapted = adaptNativeDraftDeletion(adapted);
  adapted = adaptNativeActivityActorDisclosure(adapted);
  adapted = adaptCoreDraftCustomerActions(adapted);
  adapted = adaptReportedDraftMutationErrors(adapted);
  adapted = adaptNativeDraftEditInitiation(adapted);
  adapted = rewriteCoreDraftHooks(adapted, native, core);
  return adaptNativeDraftItemsSave(
    adapted,
    path.join(core, "draft-item-editor-context.tsx"),
  );
}
