import type { Context, MedusaContainer } from "@medusajs/framework/types";
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils";
import { nativeSalesAmount, type SalesSql } from "./sales-scope";

/** Trusted server predicates use report_company.id and report_order.id, never HTTP SQL. */
export type NativeSalesReportInput = {
  company_filter: SalesSql;
  excluded_orders: SalesSql;
  from?: string;
  to?: string;
  currency_code?: string;
  limit: number;
};
export type NativeSalesReportOrder = {
  id: string;
  company_id: string;
  created_at: string;
  currency_code: string;
  amount: string | null;
};
/** Read model only: native creation time/current total are not a reconstructed sale snapshot.
 * A SQL-selected ID missing from Graph fails the request: skipping it could erase
 * the shared bound's overflow sentinel. The caller may retry with fresh data. */
export async function readNativeSalesReportOrders(
  scope: MedusaContainer,
  input: NativeSalesReportInput,
  context: Context = {},
): Promise<NativeSalesReportOrder[]> {
  if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 10001)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Invalid report bound",
    );
  const where = [
    "report_order.deleted_at is null",
    "report_order.is_draft_order=false",
    "report_context.deleted_at is null",
    "report_company.deleted_at is null",
    `(${input.company_filter.sql})`,
    `(${input.excluded_orders.sql})`,
  ];
  const bindings = [
    ...input.company_filter.bindings,
    ...input.excluded_orders.bindings,
  ];
  if (input.from) {
    where.push("report_order.created_at >= ?");
    bindings.push(input.from);
  }
  if (input.to) {
    where.push("report_order.created_at < ?");
    bindings.push(input.to);
  }
  if (input.currency_code) {
    where.push("report_order.currency_code=?");
    bindings.push(input.currency_code);
  }
  const sql = `select distinct report_order.id,report_context.company_id,report_order.created_at,report_order.currency_code from "order" report_order join b2b_order_context report_context on report_context.order_id=report_order.id join b2b_company report_company on report_company.id=report_context.company_id where ${where.join(" and ")} order by report_order.created_at,report_order.id limit ?`;
  const manager = context.transactionManager ?? context.manager;
  const result = manager
    ? await (manager as any).execute(sql, [...bindings, input.limit])
    : await scope
        .resolve<any>(ContainerRegistrationKeys.PG_CONNECTION)
        .raw(sql, [...bindings, input.limit]);
  const selected: any[] = Array.isArray(result) ? result : (result.rows ?? []);
  const query = scope.resolve<any>(ContainerRegistrationKeys.QUERY);
  const output: NativeSalesReportOrder[] = [];
  for (let offset = 0; offset < selected.length; offset += 100) {
    const batch = selected.slice(offset, offset + 100);
    const { data } = await query.graph({
      entity: "order",
      fields: ["id", "raw_total", "total"],
      filters: { id: batch.map((row) => row.id) },
    });
    const byId = new Map<string, any>(data.map((row: any) => [row.id, row]));
    for (const row of batch) {
      const native = byId.get(row.id);
      if (!native)
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "Report data changed; retry the request",
        );
      output.push({
        id: row.id,
        company_id: row.company_id,
        created_at: new Date(row.created_at).toISOString(),
        currency_code: row.currency_code,
        amount: nativeSalesAmount(native.raw_total ?? native.total),
      });
    }
  }
  return output;
}
