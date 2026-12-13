/** Trusted backend contract. The caller authorizes its actor and Company before mutation. */
export {
  registerNegotiationFeature,
  negotiationFeatures,
  assertNegotiationOrigin,
  type NegotiationFeature,
  type NegotiationOrigin,
} from "./lib/features";
export {
  confirmProposition,
  type ConfirmPropositionInput,
} from "./workflows/confirm";
export { generatePublishedOfferDocumentWorkflow } from "./workflows/generate-published-offer-document";
export { withPropositionLease } from "./lib/lease";
export {
  projectPublishedOfferDocument,
  generatePublishedOfferDocument,
  type PublishedOfferDocumentProfiles,
} from "./lib/document-integration";
export { assertRevision, assertTransition } from "./lib/policy";
export { lifecycleOf, lifecycleView, isStoreVisible } from "./lib/lifecycle";
export type { default as NegotiationService } from "../modules/b2b-proposition-management/service";

export { acceptProposition } from "./lib/commercial-acceptance";
export { readNegotiatedDraftPurchase } from "./lib/draft-purchase";
export type { DraftPlacementInput, DraftPlacementExtension, DraftPlacementReceipt } from "./lib/draft-placement-types";
export { readDraftPlacementAuthorization } from "./lib/draft-placement";
