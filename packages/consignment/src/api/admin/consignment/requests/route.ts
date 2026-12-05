import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import { createRequestWorkflow } from "../../../../workflows/requests";
import { queryRequests, presentRequest } from "../../../../lib/requests";
import type { CreateRequestSchema } from "../../../../lib/request-input";
export async function POST(
  req: AuthenticatedMedusaRequest<CreateRequestSchema>,
  res: MedusaResponse,
) {
  const { result } = await createRequestWorkflow(req.scope).run({
    input: { ...req.validatedBody, actor_id: req.auth_context.actor_id },
  });
  res.status(201).json({ request: result });
}
export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
) {
  const requests = (await queryRequests(req.scope, {})).map(presentRequest);
  res.json({ requests, count: requests.length });
}
