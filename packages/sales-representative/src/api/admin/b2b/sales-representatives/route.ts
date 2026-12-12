import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { merchant, service } from "../../../helpers";
export const GET = async (req: AuthenticatedMedusaRequest,res: MedusaResponse) => {
  merchant(req);
  const {limit="50",offset="0",q=""} = req.query;
  if (typeof q !== "string" || ![limit,offset].every(value=>typeof value === "string" && /^\d+$/.test(value)))
    throw new MedusaError(MedusaError.Types.INVALID_DATA,"Invalid representative pagination");
  res.json(await service(req).listRepresentatives(Number(limit),Number(offset),q));
};
