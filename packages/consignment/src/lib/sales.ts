import { queryCounts } from "./counts";
import { graph, invalidLogistics } from "./logistics";
export const salesFields = [
  "*",
  "lines.*",
  "company.id",
  "company.name",
  "stock_location.id",
  "declarant.id",
  "order.id",
  "order.total",
  "order.currency_code",
  "order.display_id",
];
export async function querySales(container: any, filters: any = {}) {
  return graph(container, "consignment_sales_report", salesFields, filters, {
    take: 1000,
    order: { created_at: "DESC" },
  });
}
export function presentSales(r: any) {
  const s = r.snapshot;
  return {
    id: r.id,
    type: "sales_report",
    status: r.status,
    created_at: r.created_at,
    declared_at: r.declared_at,
    validated_at: r.validated_at,
    period_start: new Date(r.period_start).toISOString().slice(0, 10),
    period_end: new Date(r.period_end).toISOString().slice(0, 10),
    company: s.company,
    store: s.store,
    declarant: s.declarant,
    lines: s.lines,
    order: r.order || null,
  };
}
export async function readSales(container: any, id: string) {
  const [r] = await querySales(container, { id });
  if (!r) throw invalidLogistics("Sales report not found");
  return presentSales(r);
}
// Inclusive UTC days: even an explained count remains a cutoff for NEW reports.
export async function assertSalesPeriodAfterValidatedCounts(
  container: any,
  store: string,
  start: Date,
): Promise<void> {
  const counts = await queryCounts(container, { stock_location_id: store });
  if (counts.some((r) => r.validation_started_at && !r.validated_at))
    throw invalidLogistics(
      "Complete pending count recovery before recording sales",
    );
  const day = start.toISOString().slice(0, 10);
  if (
    counts.some(
      (r) =>
        r.validated_at &&
        day <= new Date(r.counted_at).toISOString().slice(0, 10),
    )
  )
    throw invalidLogistics(
      "Sales period is before or overlaps a validated stock count (inclusive UTC days). Reconciliation is required; explaining variance does not reopen that period.",
    );
}
export async function correlatedSalesOrder(container: any, key: string) {
  const matches: any[] = [];
  for (let skip = 0; ; skip += 100) {
    const rows = await graph(
      container,
      "order",
      [
        "id",
        "metadata",
        "items.variant_id",
        "items.quantity",
        "status",
        "currency_code",
        "total",
      ],
      {},
      { take: 100, skip, order: { id: "ASC" } },
    );
    matches.push(
      ...rows.filter(
        (r: any) => r.metadata?.consignment_sales_operation === key,
      ),
    );
    if (rows.length < 100) break;
  }
  if (matches.length > 1)
    throw invalidLogistics(
      "Multiple native orders match this report; reconciliation is required",
    );
  return matches[0];
}
