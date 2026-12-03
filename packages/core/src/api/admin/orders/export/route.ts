import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { exportScopedOrdersWorkflow } from "../../../../workflows/order-export";

/** Keep the native asynchronous export response, with a durable personal scope. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const { transaction } = await exportScopedOrdersWorkflow(req.scope).run({
    input: {
      select: req.queryConfig.fields ?? [],
      filter: req.filterableFields,
      attribution: { type: "personal" },
    },
  });
  return res.status(202).json({ transaction_id: transaction.transactionId });
}
