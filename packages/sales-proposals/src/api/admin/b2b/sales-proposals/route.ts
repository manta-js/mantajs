import { proposalEndpoint } from "../../../../negotiation/lib/http";
import { commercialCollection, companyDraftProposal, shareCompanyDraft } from "../../../../negotiation/lib/admin-commercial";
import { adminCreateTransfer } from "../../../../negotiation/lib/cart-transfer";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";

export function GET(req: MedusaRequest, res: MedusaResponse) {
  return proposalEndpoint(req.query.draft_order_id === undefined ? commercialCollection : companyDraftProposal, "adminCollection")(req,res);
}
export function POST(req: MedusaRequest, res: MedusaResponse) {
  return (req.body as any)?.draft_order_id !== undefined
    ? proposalEndpoint(shareCompanyDraft, "shareCompanyDraft")(req,res)
    : proposalEndpoint(adminCreateTransfer, "transferCreate")(req,res);
}
