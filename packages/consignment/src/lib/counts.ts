import { graph, invalidLogistics as invalid } from "./logistics";
export async function queryCounts(container: any, filters: any = {}) {
  const rows: any[] = [];
  for (let skip = 0; ; skip += 100) {
    const page = await graph(
      container,
      "consignment_stock_count",
      ["*", "lines.*"],
      filters,
      { take: 100, skip, order: { id: "ASC" } },
    );
    rows.push(...page);
    if (page.length < 100) return rows;
  }
}
export function presentCount(r: any) {
  return {
    id: r.id,
    type: "count" as const,
    status: r.status,
    created_at: r.created_at,
    counted_at: r.counted_at,
    validated_at: r.validated_at,
    validation_actor: r.validation_actor,
    explanation: r.explanation,
    ...r.snapshot,
  };
}
export async function readCount(container: any, id: string) {
  const [r] = await queryCounts(container, { id });
  if (!r) throw invalid("Stock count not found");
  return presentCount(r);
}
// Called under store + sorted item locks. No invented history when a native
// movement may have committed but its custom completion is still pending.
export async function assertCountable(
  container: any,
  store: string,
  own?: string,
) {
  const sales = await graph(
    container,
    "consignment_sales_report",
    ["id", "status", "plan", "order.id"],
    { stock_location_id: store },
    { take: null },
  );
  if (sales.some((r: any) => r.status !== "validated" && (r.plan || r.order)))
    throw invalid("Complete pending sales recovery before counting stock");
  const counts = await queryCounts(container, { stock_location_id: store });
  if (
    counts.some(
      (r) => r.id !== own && r.validation_started_at && !r.validated_at,
    )
  )
    throw invalid(
      "Complete pending stock count validation before counting stock",
    );
  const effects = await graph(
    container,
    "consignment_stock_effect",
    ["operation_id", "evidence"],
    { applied: false },
    { take: null },
  );
  if (
    effects.some(
      (e: any) => e.operation_id !== own && e.evidence.location === store,
    )
  )
    throw invalid(
      "Complete pending native stock effects before counting stock",
    );
  const operations = await graph(
    container,
    "consignment_logistics_operation",
    ["plan", "request_id", "return_id"],
    {},
    { take: null },
  );
  for (const op of operations) {
    if (op.plan?.source?.id !== store && op.plan?.target?.id !== store)
      continue;
    const entity = op.return_id ? "consignment_return" : "consignment_request",
      id = op.return_id || op.request_id;
    const [r] = await graph(container, entity, ["fulfillment.delivered_at"], {
      id,
    });
    if (!r?.fulfillment?.delivered_at)
      throw invalid(
        "Complete pending shipment or receipt before counting stock",
      );
  }
}
