import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { merchant } from "../../../helpers";
export const GET = async (req: AuthenticatedMedusaRequest,res: MedusaResponse) => {
  res.json({installed:true,user_id:merchant(req),restricted:false,profile:null});
};
