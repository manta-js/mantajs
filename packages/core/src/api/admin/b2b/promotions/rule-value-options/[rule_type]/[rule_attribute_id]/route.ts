import type { MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { GET as nativeGET } from "@medusajs/medusa/api/admin/promotions/rule-value-options/[rule_type]/[rule_attribute_id]/route";
export async function GET(req: Parameters<typeof nativeGET>[0], res: MedusaResponse) {
  if (req.params.rule_attribute_id === "customer_group")
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Use Company groups for business purchases");
  return nativeGET(req, res);
}
