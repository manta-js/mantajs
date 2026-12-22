import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { core } from "../../../../../lib/context";
import {
  configurationManagedInCode,
  readCommerceSettings,
} from "../../../../../lib/commerce-settings";

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  return res.json({
    commerce: await readCommerceSettings(core(req.scope)),
    capabilities: { sales_representative: req.scope.hasRegistration("sales_representative") },
  });
}

export async function POST(_req: MedusaRequest, _res: MedusaResponse) {
  return configurationManagedInCode();
}
