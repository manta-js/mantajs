import { proposalEndpoint } from "../../../../../../negotiation/lib/http";
import { followup } from "../../../../../../negotiation/lib/api";
export const GET = proposalEndpoint(followup, "followup");
export const POST = proposalEndpoint(followup, "followup");
