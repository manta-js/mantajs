import { proposalEndpoint } from "../../../../../../negotiation/lib/http";
import { deliveryRequests } from "../../../../../../negotiation/lib/delivery-api";
export const GET = proposalEndpoint(deliveryRequests, "deliveryRequests");
export const POST = proposalEndpoint(deliveryRequests, "deliveryRequests");
