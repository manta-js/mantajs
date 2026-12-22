import { storeProposalEndpoint } from "../../../../../../negotiation/lib/http";
import { reject } from "../../../../../../negotiation/lib/api";
export const POST = storeProposalEndpoint(reject, "reject");
