import { storeProposalEndpoint } from "../../../../../../../../negotiation/lib/http";
import { storeDownloadPublishedOfferDocument } from "../../../../../../../../negotiation/lib/document-integration";
export const GET = storeProposalEndpoint(storeDownloadPublishedOfferDocument, "storeDownloadPublishedOfferDocument");
