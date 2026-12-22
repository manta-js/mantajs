import { proposalEndpoint } from "../../../../../../negotiation/lib/http";
import { quoteMessage } from "../../../../../../negotiation/lib/api";
export const GET = proposalEndpoint(quoteMessage, "quoteMessage");
export const POST = proposalEndpoint(quoteMessage, "quoteMessage");
