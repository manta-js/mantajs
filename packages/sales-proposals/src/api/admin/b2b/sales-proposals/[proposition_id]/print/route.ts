import { proposalEndpoint } from "../../../../../../negotiation/lib/http";
import { printPublishedOffer } from "../../../../../../negotiation/lib/admin-commercial";
export const GET = proposalEndpoint(printPublishedOffer, "printPublishedOffer");
