import { proposalEndpoint } from "../../../../../../negotiation/lib/http";
import { convertSalesProposal } from "../../../../../../negotiation/lib/admin-commercial";
export const POST = proposalEndpoint(convertSalesProposal, "convertSalesProposal");
