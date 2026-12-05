import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import { validateStockCountWorkflow } from "../../../../../../workflows/counts";
export async function POST(
  req: AuthenticatedMedusaRequest<Record<string, never>>,
  res: MedusaResponse,
) {
  const { result } = await validateStockCountWorkflow(req.scope).run({
    input: {
      ...req.validatedBody,
      id: req.params.id,
      actor_id: req.auth_context.actor_id,
    },
  });
  res.json({ count: result });
}
