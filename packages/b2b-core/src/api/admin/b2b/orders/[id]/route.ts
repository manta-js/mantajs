import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { getOrderDetailWorkflow } from "@medusajs/medusa/core-flows";
import { core } from "../../../../../lib/context";
import { orderContextCompany } from "../../../../../steps/company-resources";

/**
 * Native order detail for a Company order or attributed Company draft.
 * guardB2BOrderResource has already rejected personal and pending ids; the
 * response adds the Company context.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { result: order } = await getOrderDetailWorkflow(req.scope).run({
    input: {
      fields: req.queryConfig.fields,
      order_id: req.params.id,
      version: (req.validatedQuery as { version?: number }).version,
    },
  });
  const [binding] = await core(req.scope).listOrderContexts(
    { order_id: req.params.id },
    { take: 1 },
  );
  return res.json({
    order: {
      ...order,
      b2b_context: binding,
      company: await orderContextCompany(req.scope, binding),
    },
  });
}

/** Native handler; guardB2BOrderResource limits writes to confirmed Company orders. */
export { POST } from "@medusajs/medusa/api/admin/orders/[id]/route";
