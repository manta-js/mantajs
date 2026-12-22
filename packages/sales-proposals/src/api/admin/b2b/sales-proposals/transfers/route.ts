import { proposalEndpoint } from "../../../../../negotiation/lib/http";
import { adminListTransfers } from "../../../../../negotiation/lib/cart-transfer";
export const GET = proposalEndpoint(adminListTransfers, "transferList");
