import { graph, invalidLogistics } from "./logistics";
export async function queryReturns(container: any, filters: any = {}) {
  return graph(
    container,
    "consignment_return",
    ["*", "lines.*", "fulfillment.*", "fulfillment.items.*"],
    filters,
    { take: 1000, order: { created_at: "DESC" } },
  );
}
export function presentReturn(row: any) {
  const f = row.fulfillment;
  return {
    id: row.id,
    type: "return" as const,
    created_at: row.created_at,
    ...row.snapshot,
    status: f?.delivered_at
      ? "received"
      : f?.shipped_at
        ? "shipped"
        : f?.packed_at
          ? "prepared"
          : "draft",
    shipment: f
      ? {
          packed_at: f.packed_at,
          shipped_at: f.shipped_at,
          delivered_at: f.delivered_at,
        }
      : null,
  };
}
export async function readReturn(container: any, id: string) {
  const [row] = await queryReturns(container, { id });
  if (!row) throw invalidLogistics("Return not found");
  const [op] = await container
    .resolve("consignment")
    .listLogisticsOperations({ return_id: id });
  return {
    ...presentReturn(row),
    preparation_target_id: op?.plan?.target?.id || null,
    logistics_started: !!op,
    shipment: row.fulfillment
      ? {
          ...presentReturn(row).shipment,
          source: op?.plan?.source,
          target: op?.plan?.target,
        }
      : null,
  };
}
