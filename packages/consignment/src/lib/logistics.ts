import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils";
import { readLinks } from "./stores";
export const invalidLogistics = (message: string) =>
  new MedusaError(MedusaError.Types.INVALID_DATA, message);
export async function graph(
  container: any,
  entity: string,
  fields: string[],
  filters: any = {},
  pagination: any = { take: 1000 },
) {
  return (
    await container
      .resolve(ContainerRegistrationKeys.QUERY)
      .graph({ entity, fields, filters, pagination })
  ).data;
}
export async function warehouses(container: any) {
  const linked = new Set(
    (await readLinks(container, { is_consignment: true })).map(
      (l: any) => l.stock_location_id,
    ),
  );
  const locations = await graph(container, "stock_location", ["id", "name"]);
  const stores = await graph(container, "store", ["default_location_id"]);
  return {
    warehouses: locations.filter((l: any) => !linked.has(l.id)),
    default_source_id: stores[0]?.default_location_id || null,
  };
}
export async function nativeLevel(
  container: any,
  inventory_item_id: string,
  location_id: string,
) {
  const [level] = await graph(
    container,
    "inventory_level",
    [
      "id",
      "inventory_item_id",
      "location_id",
      "stocked_quantity",
      "reserved_quantity",
      "metadata",
      "updated_at",
    ],
    { inventory_item_id, location_id },
  );
  if (!level)
    throw invalidLogistics(
      "Inventory level is missing at the selected location. Configure native inventory first.",
    );
  return level;
}
export const fulfillmentFields = [
  "id",
  "location_id",
  "provider_id",
  "shipping_option_id",
  "packed_at",
  "shipped_at",
  "delivered_at",
  "canceled_at",
  "metadata",
  "items.*",
];
// Query cannot filter nested metadata. Scan ALL pages restricted by native location.
// The correlation is persisted in the same native create transaction as the fulfillment.
export async function correlatedFulfillment(
  container: any,
  source: string,
  key: string,
) {
  const matches: any[] = [];
  for (let skip = 0; ; skip += 100) {
    const rows = await graph(
      container,
      "fulfillment",
      fulfillmentFields,
      { location_id: source },
      { take: 100, skip, order: { id: "ASC" } },
    );
    matches.push(
      ...rows.filter((f: any) => f.metadata?.consignment_operation === key),
    );
    if (rows.length < 100) break;
  }
  if (matches.length > 1)
    throw invalidLogistics(
      "Multiple native shipments match this operation. Manual reconciliation is required.",
    );
  return matches[0];
}
