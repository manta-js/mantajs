import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { selectCompanyOrders } from "../../../../../steps/company-resources";
import { currentSalesScope, salesCapability } from "../../../../../sales-scope";
import { normalizeOrderForExport } from "../../../../../lib/order-export";
import { json2csv } from "json-2-csv";
import { MedusaError } from "@medusajs/framework/utils";
import { once } from "node:events";
/** Paginated transaction export. Consumers follow offset until count is reached. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const companyId =
    typeof req.query.company_id === "string" ? req.query.company_id : undefined;
  if (req.query.format !== "csv")
    return res.json(await selectCompanyOrders(req.scope, companyId, req.query));
  const selection = currentSalesScope(req.scope);
  const refresh = async () => {
    if (!selection) return;
    const profile = await salesCapability(req.scope)?.getProfile(
      selection.actor_id,
    );
    if (profile && !profile.active)
      throw new MedusaError(
        MedusaError.Types.FORBIDDEN,
        "Sales profile is inactive",
      );
    if (profile?.mode === "restricted" && !selection.restricted)
      throw new MedusaError(
        MedusaError.Types.FORBIDDEN,
        "Portfolio mode changed. Reload the export.",
      );
  };
  await refresh();
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader(
    "Content-Disposition",
    'attachment; filename="company-orders.csv"',
  );
  res.setHeader("Cache-Control", "private, no-store");
  let first = true;
  let cursor: string | undefined;
  try {
    for (;;) {
      if (res.destroyed) return;
      await refresh();
      const { orders } = await selectCompanyOrders(
        req.scope,
        companyId,
        { ...req.query, limit: 100, offset: 0, order: "id" },
        undefined,
        cursor ? { id: { $gt: cursor } } : {},
      );
      if (!orders.length) break;
      await refresh();
      const csv = json2csv(orders.map(normalizeOrderForExport), {
        prependHeader: first,
        preventCsvInjection: true,
        emptyFieldValue: "",
      });
      if (!res.write(`${first ? "" : "\n"}${csv}`)) await once(res, "drain");
      first = false;
      cursor = orders.at(-1).id;
      if (orders.length < 100) break;
    }
    if (first) res.write("Order_ID,Display_ID,Total,Currency Code\n");
    return res.end();
  } catch (error) {
    if (res.headersSent) {
      res.destroy(error as Error);
      return;
    }
    throw error;
  }
}

import { exportScopedOrdersWorkflow } from "../../../../../workflows/order-export";
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const selection = currentSalesScope(req.scope);
  if (selection?.restricted || selection?.user_ids || selection?.unassigned)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Use the authenticated CSV download for portfolio exports",
    );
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
