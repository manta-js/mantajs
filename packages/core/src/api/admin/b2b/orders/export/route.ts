import { assertBuyerOrderAccess, buyerOrderListFilters } from "../../../../../lib/buyer-order-participation";
import { validateAndTransformQuery, type MedusaRequest, type MedusaResponse } from "@medusajs/framework/http";
import { z } from "@medusajs/framework/zod";
import { listTransformQueryConfig } from "@medusajs/medusa/api/admin/orders/query-config";
import { AdminGetB2BOrdersParams, companyOrderPageBounds } from "../../../../../lib/company-order-list";
import { scopedOrderFilters } from "../../../../../lib/order-segmentation";
import { selectCompanyOrders } from "../../../../../steps/company-resources";
import { currentSalesScope, salesCapability } from "../../../../../sales-scope";
import { normalizeOrderForExport } from "../../../../../lib/order-export";
import { json2csv } from "json-2-csv";
import { MedusaError } from "@medusajs/framework/utils";
import { once } from "node:events";
// Native table URLs encode date operators as JSON and multi-selects as CSV.
// Normalize those known UI encodings, then validate them with the native schema.
const validateGetQuery = validateAndTransformQuery(z.preprocess(input => {
  const query = { ...(input as Record<string, unknown>) };
  for (const key of ["created_at", "updated_at", "total"]) {
    if (typeof query[key] !== "string" || !/^[\[{]/.test((query[key] as string).trim())) continue;
    try { query[key] = JSON.parse(query[key] as string); }
    catch { throw new MedusaError(MedusaError.Types.INVALID_DATA, `Invalid ${key} filter`); }
  }
  for (const key of ["region_id", "sales_channel_id", "status"]) {
    if (typeof query[key] === "string") query[key] = (query[key] as string).split(",").filter(Boolean);
  }
  return query;
}, AdminGetB2BOrdersParams.and(z.object({ format: z.literal("csv").optional() }))), listTransformQueryConfig);
/** Paginated transaction export. Consumers follow offset until count is reached. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  let validationError: unknown;
  await validateGetQuery(req, res, error => { validationError = error; });
  if (validationError) throw validationError;
  companyOrderPageBounds(req, res, () => undefined);
  await assertBuyerOrderAccess(req, res);
  const { company_id: selectedCompany, format, ...filters } = req.filterableFields;
  const companyId = typeof selectedCompany === "string" ? selectedCompany : undefined;
  const page = req.queryConfig.pagination;
  const pageQuery = { limit: page.take, offset: page.skip, order: req.query.order };
  if (format !== "csv")
    return res.json(await selectCompanyOrders(req.scope, companyId, pageQuery, req.queryConfig.fields, buyerOrderListFilters(filters)));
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
        { limit: 100, offset: 0, order: "id" },
        undefined,
        scopedOrderFilters(buyerOrderListFilters(filters), cursor ? { id: { $gt: cursor } } : {}),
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
  if (req.query?.buyer_id !== undefined || req.filterableFields?.buyer_id !== undefined)
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Use the authenticated GET export for Buyer filters");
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
