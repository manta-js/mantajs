import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { assignmentBody, company, merchant, service } from "../../../../../helpers";
export const GET = async (req: AuthenticatedMedusaRequest,res: MedusaResponse) => {
  const id = await company(req);
  res.json({sales_representative:(await service(req).effectiveRepresentatives([id]))[id][0] ?? null});
};
export const POST = async (req: AuthenticatedMedusaRequest,res: MedusaResponse) => {
  const {user_id} = assignmentBody(req.body);
  const id = await company(req);
  res.json({sales_representative:await service(req).setCompanyRepresentative(id,user_id,merchant(req))});
};
