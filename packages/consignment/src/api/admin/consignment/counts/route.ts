import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import { createStockCountWorkflow } from "../../../../workflows/counts";
import { queryCounts, presentCount } from "../../../../lib/counts";
import type { CreateCountSchema } from "../../../../lib/count-input";
export async function POST(
  req: AuthenticatedMedusaRequest<CreateCountSchema>,
  res: MedusaResponse,
) {
  const { result } = await createStockCountWorkflow(req.scope).run({
    input: { ...req.validatedBody, actor_id: req.auth_context.actor_id },
  });
  res.status(201).json({ count: result });
}
export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
) {
  const counts = (await queryCounts(req.scope)).map(presentCount);
  res.json({ counts, count: counts.length });
}
