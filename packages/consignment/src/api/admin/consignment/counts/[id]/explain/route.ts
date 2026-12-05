import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import { explainStockCountWorkflow } from "../../../../../../workflows/counts";
export async function POST(
  req: AuthenticatedMedusaRequest<{ reason: string }>,
  res: MedusaResponse,
) {
  const { result } = await explainStockCountWorkflow(req.scope).run({
    input: {
      ...req.validatedBody,
      id: req.params.id,
      actor_id: req.auth_context.actor_id,
    },
  });
  res.json({ count: result });
}
