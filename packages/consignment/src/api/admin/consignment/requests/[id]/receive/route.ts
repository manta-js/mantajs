import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import { consignmentLogisticsWorkflow } from "../../../../../../workflows/logistics";
export async function POST(
  req: AuthenticatedMedusaRequest<{ source_location_id?: string }>,
  res: MedusaResponse,
) {
  const { result } = await consignmentLogisticsWorkflow(req.scope).run({
    input: {
      id: req.params.id,
      actor_id: req.auth_context.actor_id,
      action: "receive",
      ...req.validatedBody,
    },
  });
  res.json({ request: result });
}
