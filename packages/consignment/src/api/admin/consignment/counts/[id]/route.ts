import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import { readCount } from "../../../../../lib/counts";
export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
) {
  res.json({ count: await readCount(req.scope, req.params.id) });
}
