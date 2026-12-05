import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import { requestActionWorkflow } from "../../../../../../workflows/requests";
import type { RejectRequestSchema } from "../../../../../../lib/request-input";
export async function POST(
  req: AuthenticatedMedusaRequest<RejectRequestSchema>,
  res: MedusaResponse,
) {
  const { result } = await requestActionWorkflow(req.scope).run({
    input: {
      id: req.params.id,
      action: "reject",
      actor_id: req.auth_context.actor_id,
      reason: req.validatedBody.reason,
    },
  });
  res.json({ request: result });
}
