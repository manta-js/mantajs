import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import { requestActionWorkflow } from "../../../../../../workflows/requests";
import type { RejectRequestSchema } from "../../../../../../lib/request-input";
export async function POST(
  req: AuthenticatedMedusaRequest<Record<string, never>>,
  res: MedusaResponse,
) {
  const { result } = await requestActionWorkflow(req.scope).run({
    input: {
      id: req.params.id,
      action: "approve",
      actor_id: req.auth_context.actor_id,
    },
  });
  res.json({ request: result });
}
