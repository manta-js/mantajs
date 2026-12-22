import { storeProposalEndpoint } from "../../../../../../negotiation/lib/http";
import { requestChange } from "../../../../../../negotiation/lib/api";
export const POST = storeProposalEndpoint(requestChange, "requestChange");
