import { adaptCoreDraftIdentity } from "./adapt-core-draft-identity.mts";
import { adaptCompanyContactMenu } from "./commercial-draft-contact-menu.mts";
import { adaptNativeDraftDeletion } from "./native-draft-deletion.mts";
import { adaptNativeDraftItemsSave } from "./native-draft-items-save.mts";
import { adaptNativeDraftPromotions } from "./native-draft-promotions.mts";
import { adaptNativeActivityActorDisclosure } from "./native-activity-actor-disclosure.mts";
import { adaptBoundNegotiationDraft } from "./negotiation-native-draft-adapter.mts";
import { adaptNativeDraftEditInitiation } from "./native-draft-edit-initiation.mts";
import path from "node:path";
/** One composition used by both facade builds and their regression test. Keep
 * native version/section checks in the same order as the production pipeline. */
export function adaptCommercialDraftRuntime(source: string, runtimeModule: string, core: string) {
  let contents = source.replace('from "@medusajs/dashboard/hooks";', `from ${JSON.stringify(runtimeModule)};`);
  contents = adaptBoundNegotiationDraft(contents);
  contents = adaptNativeDraftDeletion(contents);
  contents = adaptCompanyContactMenu(contents);
  contents = adaptCoreDraftIdentity(contents, core);
  contents = adaptNativeActivityActorDisclosure(contents);
  contents = adaptNativeDraftEditInitiation(contents);
  contents = adaptNativeDraftPromotions(contents);
  return adaptNativeDraftItemsSave(contents, path.join(core, "draft-item-editor-context.tsx"));
}
