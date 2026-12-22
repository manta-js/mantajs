import { proposalEndpoint } from "../../../../../../negotiation/lib/http";
import { reject } from "../../../../../../negotiation/lib/api";
export const POST = proposalEndpoint(reject, "reject");
