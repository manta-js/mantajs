import { proposalEndpoint } from "../../../../../../negotiation/lib/http";
import { publish } from "../../../../../../negotiation/lib/api";
export const POST = proposalEndpoint(publish, "publish");
