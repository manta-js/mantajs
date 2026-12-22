import { storeProposalEndpoint } from "../../../../../../negotiation/lib/http";
import { confirm } from "../../../../../../negotiation/lib/api";
export const POST = storeProposalEndpoint(confirm, "confirm");
