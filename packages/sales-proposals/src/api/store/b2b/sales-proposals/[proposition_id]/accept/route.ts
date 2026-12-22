import { storeProposalEndpoint } from "../../../../../../negotiation/lib/http";
import { accept } from "../../../../../../negotiation/lib/api";
export const POST = storeProposalEndpoint(accept, "accept");
