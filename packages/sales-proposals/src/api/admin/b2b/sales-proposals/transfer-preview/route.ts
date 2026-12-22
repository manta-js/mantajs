import { proposalEndpoint } from "../../../../../negotiation/lib/http";
import { adminTransferPreview } from "../../../../../negotiation/lib/cart-transfer";
export const GET = proposalEndpoint(adminTransferPreview, "transferPreview");
