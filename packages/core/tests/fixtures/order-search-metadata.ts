import { ReferenceKind } from "@medusajs/framework/mikro-orm/core";
/** Discovered metadata boundary for the pinned native helper unit tests.
 * This is not a persisted PostgreSQL or HTTP search qualification. */
export function orderSearchMetadata() {
  const scalar = (name: string, type = "text") => ({ name, searchable: true, kind: ReferenceKind.SCALAR, columnTypes: [type] });
  const address = { name: "OrderAddress", className: "OrderAddress", properties: Object.fromEntries(["company", "first_name", "last_name", "address_1", "address_2", "city", "province", "postal_code", "phone"].map(name => [name, scalar(name)])), relations: [] };
  const metadata = { name: "Order", className: "Order", properties: { display_id: scalar("display_id", "integer"), custom_display_id: scalar("custom_display_id"), email: scalar("email") }, relations: ["shipping_address", "billing_address"].map(name => ({ name, searchable: true, targetMeta: address, type: "OrderAddress", mapToPk: false })) };
  const manager: any = { getDriver: () => ({ getMetadata: () => ({ get: (name: string) => { if (name !== "Order") throw Error("Unexpected native entity"); return metadata; } }) }) };
  const scope: any = { resolve: () => ({ baseRepository_: { getActiveManager: () => manager } }) };
  return { manager, scope };
}
