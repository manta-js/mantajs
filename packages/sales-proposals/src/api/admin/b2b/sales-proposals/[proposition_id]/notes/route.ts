import { proposalEndpoint } from "../../../../../../negotiation/lib/http";
import { notes } from "../../../../../../negotiation/lib/api";
export const GET = proposalEndpoint(notes, "notes");
export const POST = proposalEndpoint(notes, "notes");
