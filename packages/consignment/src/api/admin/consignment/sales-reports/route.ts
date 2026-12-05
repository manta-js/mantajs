import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import type { CreateSalesSchema } from "../../../../lib/sales-input";
import { createSalesReportWorkflow } from "../../../../workflows/sales";
export async function POST(
  req: AuthenticatedMedusaRequest<CreateSalesSchema>,
  res: MedusaResponse,
) {
  const { result } = await createSalesReportWorkflow(req.scope).run({
    input: { ...req.validatedBody, actor_id: req.auth_context.actor_id },
  });
  res.status(201).json({ report: result });
}
