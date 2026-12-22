import { proposalEndpoint } from "../../../../../../negotiation/lib/http";
import { adminGeneratePublishedOfferDocument } from "../../../../../../negotiation/lib/document-integration";
import { adminListPublishedOfferDocuments } from "../../../../../../negotiation/lib/document-integration";
export const GET = proposalEndpoint(adminListPublishedOfferDocuments, "adminListPublishedOfferDocuments");
export const POST = proposalEndpoint(adminGeneratePublishedOfferDocument, "adminGeneratePublishedOfferDocument");
