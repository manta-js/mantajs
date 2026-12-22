import { storeProposalEndpoint } from "../../../../../../negotiation/lib/http";
import { storeListPublishedOfferDocuments } from "../../../../../../negotiation/lib/document-integration";
export const GET = storeProposalEndpoint(storeListPublishedOfferDocuments, "storeListPublishedOfferDocuments");
