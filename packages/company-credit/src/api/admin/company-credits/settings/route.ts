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
  const body: unknown = req.body;
  if (!body || typeof body !== "object" || Array.isArray(body) || !("enabled" in body) ||
    typeof body.enabled !== "boolean" || Object.keys(body).some(key => key !== "enabled"))
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Use { enabled: boolean }");
  await creditService(req.scope).setFeatureEnabled(body.enabled);
  res.json({ enabled: await creditService(req.scope).isFeatureEnabled() });
};
