import { adaptCoreDraftIdentity } from "./adapt-core-draft-identity.mts";
import { adaptCoreDraftManagement } from "./adapt-core-draft-management.mts";
import { adaptNativeDraftDeletion } from "./native-draft-deletion.mts";
import path from "node:path";
import { adaptNativeDraftPromotions } from "./native-draft-promotions.mts";
import { adaptNativeActivityActorDisclosure } from "./native-activity-actor-disclosure.mts";
import { adaptCoreDraftCustomerActions } from "./adapt-core-draft-customer-actions.mts";
import { adaptReportedDraftMutationErrors } from "./adapt-reported-mutation-errors.mts";
import { adaptNativeDraftEditInitiation } from "./native-draft-edit-initiation.mts";
import { rewriteCoreDraftHooks } from "./adapt-core-draft-order.mts";
import { adaptNativeDraftItemsSave } from "./native-draft-items-save.mts";
import { adaptNativeDraftHost } from "./native-draft-host.mts";

/** Compose the public Core fixes with the guarded commercial finalization.
 * Promotion section hashes must inspect the untouched native sections first.
 * Its finalizer also replaces the promotion request with the Company draft hook,
 * preserving adaptCoreDraftPromotionRequest's behavior without rewriting twice.
 */
export function adaptCoreDraftRuntime(source: string, native: string, core: string) {
  let adapted = adaptNativeDraftPromotions(source);
  adapted = adaptNativeDraftDeletion(adapted);
  adapted = adaptNativeActivityActorDisclosure(adapted);
  adapted = adaptCoreDraftCustomerActions(adapted);
  adapted = adaptCoreDraftIdentity(adapted, core);
  adapted = adaptReportedDraftMutationErrors(adapted);
  adapted = adaptNativeDraftEditInitiation(adapted);
  adapted = rewriteCoreDraftHooks(adapted, native, core);
  adapted = adaptNativeDraftItemsSave(
    adapted,
    path.join(core, "draft-item-editor-context.tsx"),
  );
  return adaptNativeDraftHost(adaptCoreDraftManagement(adapted));
}
