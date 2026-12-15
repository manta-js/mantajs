import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { identifier } from "./policy";

export type ListSummary = { reference_count: number; quantity_total: number; product_count: number | null };
type SummaryRow = { list_id: string; reference_count: string; quantity_total: string; product_count: string | null };
type Connection = { raw(sql: string, bindings: string[]): Promise<{ rows: SummaryRow[] }> };

/** Only already-authorized and paginated parent IDs enter this projection.
 * PostgreSQL returns one bounded summary per parent, never item/variant arrays.
 * The active (list_id, variant_id) index serves the selected-list join. */
export async function adminListSummaries(scope: MedusaContainer, listIds: string[]): Promise<Map<string, ListSummary>> {
  if (listIds.length > 100) throw new Error("List summary page exceeds its bound");
  const ids = [...new Set(listIds.map(identifier))];
  if (!ids.length) return new Map();
  const result = await scope.resolve<Connection>(ContainerRegistrationKeys.PG_CONNECTION).raw(`
    select selected.list_id,
      count(item.id)::text as reference_count,
      coalesce(sum(item.quantity), 0)::text as quantity_total,
      case when count(item.id) filter (where variant.id is null or variant.product_id is null) > 0 then null
        else count(distinct variant.product_id)::text end as product_count
    from unnest(array[${ids.map(() => "?").join(",")}]::text[]) as selected(list_id)
    left join saved_list_item item on item.list_id = selected.list_id and item.deleted_at is null
    left join product_variant variant on variant.id = item.variant_id and variant.deleted_at is null
    group by selected.list_id`, ids);
  return new Map(result.rows.map(row => [row.list_id, {
    reference_count: Number(row.reference_count), quantity_total: Number(row.quantity_total),
    product_count: row.product_count === null ? null : Number(row.product_count),
  }]));
}
