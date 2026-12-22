import { proposalEndpoint } from "../../../../../../negotiation/lib/http";
import { withdraw } from "../../../../../../negotiation/lib/api";
export const POST = proposalEndpoint(withdraw, "withdraw");
