import { proposalEndpoint } from "../../../../../../../negotiation/lib/http";
import { followupJournal } from "../../../../../../../negotiation/lib/api";
export const GET = proposalEndpoint(followupJournal, "followupJournal");
