import { createHash } from "node:crypto";
import { MedusaError } from "@medusajs/framework/utils";
export function conflict(message: string): never {
  throw new MedusaError(MedusaError.Types.INVALID_DATA, message);
}
export function assertRevision(p: { revision: number }, revision: number) {
  if (p.revision !== revision)
    conflict("This proposition revision has changed; reload before continuing");
}
export function assertTransition(
  status: string,
  action:
    | "edit"
    | "publish"
    | "withdraw"
    | "request-change"
    | "confirm"
    | "reject"
    | "cancel",
) {
  const permitted: Record<string, string[]> = {
    edit: [
      "draft",
      "requested",
      "published",
      "changes_requested",
      "customer_rejected",
      "merchant_rejected",
    ],
    publish: ["draft"],
    withdraw: ["draft", "requested", "published", "changes_requested"],
    cancel: ["draft", "requested", "published", "changes_requested"],
    reject: ["requested", "published", "changes_requested"],
    "request-change": ["published"],
    confirm: ["published"],
  };
  if (!permitted[action].includes(status))
    conflict(`Cannot ${action} a ${status} proposition`);
}
const addressFields = [
  "first_name",
  "last_name",
  "company",
  "address_1",
  "address_2",
  "city",
  "province",
  "postal_code",
  "country_code",
  "phone",
];
const totals = [
  "subtotal",
  "total",
  "tax_total",
  "discount_total",
  "shipping_total",
  "shipping_subtotal",
  "shipping_tax_total",
  "item_subtotal",
  "item_tax_total",
  "item_total",
  "original_total",
  "original_subtotal",
  "currency_code",
];
const pick = (object: any, keys: string[]) =>
  Object.fromEntries(
    keys
      .filter((key) => object?.[key] !== undefined)
      .map((key) => [key, object[key]]),
  );
export function publicSnapshot(order: any): any {
  const value: any = pick(order, [
    "id",
    "display_id",
    "version",
    "status",
    "is_draft_order",
    "customer_id",
    "region_id",
    "sales_channel_id",
    "email",
    ...totals,
  ]);
  if (Number(order.credit_line_total))
    value.credit_line_total = order.credit_line_total;
  value.items = (order.items ?? []).map((i: any) => ({
    ...pick(i, [
      "id",
      "variant_id",
      "title",
      "subtitle",
      "thumbnail",
      "variant_title",
      "variant_sku",
      "quantity",
      "unit_price",
      "is_tax_inclusive",
      "subtotal",
      "total",
      "tax_total",
      "discount_total",
      "original_total",
    ]),
    tax_lines: (i.tax_lines ?? []).map((l: any) =>
      pick(l, ["code", "name", "rate", "provider_id"]),
    ),
    adjustments: (i.adjustments ?? []).map((a: any) =>
      pick(a, [
        "code",
        "amount",
        "promotion_id",
        "description",
        "is_tax_inclusive",
      ]),
    ),
  }));
  value.shipping_methods = (order.shipping_methods ?? []).map((s: any) => ({
    ...pick(s, [
      "id",
      "name",
      "shipping_option_id",
      "amount",
      "is_custom_amount",
      "is_tax_inclusive",
      "subtotal",
      "total",
      "tax_total",
    ]),
    tax_lines: (s.tax_lines ?? []).map((l: any) =>
      pick(l, ["code", "name", "rate", "provider_id"]),
    ),
    adjustments: (s.adjustments ?? []).map((a: any) =>
      pick(a, ["code", "amount", "promotion_id"]),
    ),
  }));
  value.shipping_address = order.shipping_address
    ? pick(order.shipping_address, addressFields)
    : null;
  value.billing_address = order.billing_address
    ? pick(order.billing_address, addressFields)
    : null;
  value.promotions = (order.promotions ?? []).map((p: any) =>
    pick(p, ["id", "code", "type", "is_automatic"]),
  );
  return value;
}
function canonical(value: any): any {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((k) => [k, canonical(value[k])]),
    );
  return value;
}
export function commercialSignature(order: any) {
  const snapshot = JSON.parse(JSON.stringify(publicSnapshot(order)));
  delete snapshot.status;
  delete snapshot.is_draft_order;
  delete snapshot.display_id;
  delete snapshot.version;
  // Item artwork is display-only, not a financial term of the offer.
  for (const item of snapshot.items) delete item.thumbnail;
  return createHash("sha256")
    .update(JSON.stringify(canonical(snapshot)))
    .digest("hex");
}
