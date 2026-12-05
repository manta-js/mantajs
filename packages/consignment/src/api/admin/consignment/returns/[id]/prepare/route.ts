import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import { consignmentReturnLogisticsWorkflow } from "../../../../../../workflows/return-logistics";
export async function POST(
  req: AuthenticatedMedusaRequest<{ target_location_id?: string }>,
  res: MedusaResponse,
) {
  const { result } = await consignmentReturnLogisticsWorkflow(req.scope).run({
    input: {
      ...req.validatedBody,
      id: req.params.id,
      actor_id: req.auth_context.actor_id,
      action: "prepare",
    },
  });
  res.json({ return: result });
}
