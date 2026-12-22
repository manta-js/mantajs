import { storeProposalEndpoint } from "../../../../../../negotiation/lib/http";
import { getCheckoutDelivery } from "../../../../../../negotiation/lib/checkout-delivery";
import { selectCheckoutDelivery } from "../../../../../../negotiation/lib/checkout-delivery";
export const GET = storeProposalEndpoint(getCheckoutDelivery, "getCheckoutDelivery");
export const POST = storeProposalEndpoint(selectCheckoutDelivery, "selectCheckoutDelivery");
