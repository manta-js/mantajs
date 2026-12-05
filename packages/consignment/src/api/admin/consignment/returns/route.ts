import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import { createReturnWorkflow } from "../../../../workflows/returns";
import { queryReturns, presentReturn } from "../../../../lib/returns";
import type { CreateRequestSchema } from "../../../../lib/request-input";
export async function POST(
  req: AuthenticatedMedusaRequest<CreateRequestSchema>,
  res: MedusaResponse,
) {
  const { result } = await createReturnWorkflow(req.scope).run({
    input: { ...req.validatedBody, actor_id: req.auth_context.actor_id },
  });
  res.status(201).json({ return: result });
}
export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
) {
  const returns = (await queryReturns(req.scope)).map(presentReturn);
  res.json({ returns, count: returns.length });
}
