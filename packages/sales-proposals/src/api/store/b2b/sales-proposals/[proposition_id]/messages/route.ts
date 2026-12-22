import { storeProposalEndpoint } from "../../../../../../negotiation/lib/http";
import { quoteMessage } from "../../../../../../negotiation/lib/api";
export const GET = storeProposalEndpoint(quoteMessage, "quoteMessage");
export const POST = storeProposalEndpoint(quoteMessage, "quoteMessage");
