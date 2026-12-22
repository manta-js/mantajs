import { storeProposalEndpoint } from "../../../../../../negotiation/lib/http";
import { storeTransferDetail } from "../../../../../../negotiation/lib/cart-transfer";
export const GET = storeProposalEndpoint(storeTransferDetail, "storeTransferDetail");
