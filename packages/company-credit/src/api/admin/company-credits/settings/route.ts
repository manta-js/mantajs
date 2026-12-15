import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { creditService } from "../../../../workflows/steps";
import { assertCompanyCreditAdminAccess } from "../../../../lib/admin-policy";

export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  await assertCompanyCreditAdminAccess(req, res, "read", "store");
  res.json({ enabled: await creditService(req.scope).isFeatureEnabled() });
};
export const POST = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  await assertCompanyCreditAdminAccess(req, res, "update", "store");
  throw new MedusaError(MedusaError.Types.CONFLICT, "configuration_managed_in_code: configure Company Credit in medusa-config.ts", "configuration_managed_in_code");
};
