import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { selectCompanyOrders } from "../../../../../steps/company-resources";
/** Paginated transaction export. Consumers follow offset until count is reached. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const companyId =
    typeof req.query.company_id === "string" ? req.query.company_id : undefined;
  return res.json(await selectCompanyOrders(req.scope, companyId, req.query));
}

import { exportScopedOrdersWorkflow } from "../../../../../workflows/order-export";
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const { company_id: companyId, ...filters } = req.filterableFields ?? {};
  const { transaction } = await exportScopedOrdersWorkflow(req.scope).run({
    input: {
      select: req.queryConfig.fields ?? [],
      filter: filters,
      attribution: {
        type: "company",
        company_id: typeof companyId === "string" ? companyId : undefined,
      },
    },
  });
  return res.status(202).json({ transaction_id: transaction.transactionId });
}
