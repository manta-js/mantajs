import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { linkCustomersToCustomerGroupWorkflow } from "@medusajs/medusa/core-flows";
import { refetchB2CCustomerGroup } from "../../../../../lib/native-segmentation";

/**
 * Native membership update. guardB2CCustomerGroupMembers refuses non-B2C
 * additions; removals stay open so legacy Buyer members can be cleaned up.
 * The response expands B2C members only.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const { add, remove } = req.validatedBody as { add?: string[]; remove?: string[] };
  await linkCustomersToCustomerGroupWorkflow(req.scope).run({
    input: { id: req.params.id, add, remove },
  });
  res.setHeader("Cache-Control", "private, no-store");
  return res.status(200).json({
    customer_group: await refetchB2CCustomerGroup(
      req.scope,
      req.params.id,
      req.queryConfig.fields,
    ),
  });
}
