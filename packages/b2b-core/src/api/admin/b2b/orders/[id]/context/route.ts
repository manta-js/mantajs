import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { core } from "../../../../../../lib/context";
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const [b2b_context] = await core(req.scope).listOrderContexts({
    order_id: req.params.id,
  });
  const company = b2b_context
    ? await core(req.scope)
        .retrieveCompany(b2b_context.company_id)
        .catch(() => null)
    : null;
  return res.json({ b2b_context: b2b_context ?? null, company });
}
