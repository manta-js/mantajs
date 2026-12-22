import { storeProposalEndpoint } from "../../../../../negotiation/lib/http";
import { storeDetail } from "../../../../../negotiation/lib/api";
export const GET = storeProposalEndpoint(storeDetail, "storeDetail");
