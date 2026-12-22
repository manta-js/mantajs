import { proposalEndpoint } from "../../../../../../../../negotiation/lib/http";
import { adminDownloadPublishedOfferDocument } from "../../../../../../../../negotiation/lib/document-integration";
export const GET = proposalEndpoint(adminDownloadPublishedOfferDocument, "adminDownloadPublishedOfferDocument");
