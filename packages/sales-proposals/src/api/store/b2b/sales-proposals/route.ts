import { storeProposalEndpoint } from "../../../../negotiation/lib/http";
import { storeCollection } from "../../../../negotiation/lib/api";
import { storeCreateTransfer } from "../../../../negotiation/lib/cart-transfer";
export const GET = storeProposalEndpoint(storeCollection, "storeCollection");
export const POST = storeProposalEndpoint(storeCreateTransfer, "storeCreateTransfer");
