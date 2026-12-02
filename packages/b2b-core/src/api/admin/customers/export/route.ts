import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import { exportScopedCustomersWorkflow } from "../../../../workflows/customer-export";

/**
 * Native asynchronous export of B2C customers. restrictNativeCustomerExport
 * pins the segment at request time; the workflow re-applies it and expands
 * personal orders only.
 */
export async function POST(
  req: AuthenticatedMedusaRequest<{ format?: "csv" | "json"; batch_size?: number | string }>,
  res: MedusaResponse,
) {
  const { transaction } = await exportScopedCustomersWorkflow(req.scope).run({
    input: {
      select: req.queryConfig.fields ?? [],
      filter: req.filterableFields,
      format: req.validatedBody?.format,
      batch_size: req.validatedBody?.batch_size,
      to: req.auth_context.actor_id,
    },
  });
  return res.status(202).json({ transaction_id: transaction.transactionId });
}
