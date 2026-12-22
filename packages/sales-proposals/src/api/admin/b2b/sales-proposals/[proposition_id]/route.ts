import { proposalEndpoint } from "../../../../../negotiation/lib/http";
import { adminDetail } from "../../../../../negotiation/lib/api";
import { commercialDetail } from "../../../../../negotiation/lib/admin-commercial";
export const GET = proposalEndpoint(commercialDetail, "commercialDetail");
export const POST = proposalEndpoint(adminDetail, "adminDetail");
