import { storeProposalEndpoint } from "../../../../../../negotiation/lib/http";
import { cancel } from "../../../../../../negotiation/lib/api";
export const POST = storeProposalEndpoint(cancel, "cancel");
