import { storeProposalEndpoint } from "../../../../../negotiation/lib/http";
import { storeTransferPreview } from "../../../../../negotiation/lib/cart-transfer";
export const GET = storeProposalEndpoint(storeTransferPreview, "transferPreview");
