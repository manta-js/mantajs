const once = (source: string, before: string, after: string) => {
  if (source.split(before).length !== 2) throw Error(`Native Cart item adaptation changed: ${before.slice(0, 100)}`);
  return source.replace(before, after);
};
/** Reuse the pinned native Order Item/Cost inside Core's generated bundle only.
 * Cart rows have no fulfillment/RMA: keep those Order features unchanged by
 * default and suppress them explicitly for this read-only Cart presentation. */
export function adaptNativeCartItem(sourcePath: string, source: string) {
  if (!sourcePath.replaceAll("\\", "/").endsWith("/order-summary-section/order-summary-section.tsx")) return source;
  const start = source.indexOf("const Item = ({");
  const end = source.indexOf("type ExtendedReturn", start);
  if (start < 0 || end < 0) throw Error("Native Order Item boundary changed");
  let item = source.slice(start, end);
  item = once(item, "  exchanges,\n}: {", "  exchanges,\n  cartView = false,\n}: {");
  item = once(item, "  item: AdminOrderLineItem\n", "  item: AdminOrderLineItem\n  cartView?: boolean\n");
  item = once(item, "  const hasInventoryKit =\n    isInventoryManaged &&", "  const hasInventoryKit =\n    !cartView && isInventoryManaged &&");
  item = once(item, "  const hasUnfulfilledItems = item.quantity - item.detail.fulfilled_quantity > 0", "  const hasUnfulfilledItems = !cartView && item.quantity - item.detail.fulfilled_quantity > 0");
  item = once(item, "{getLocaleAmount(item.unit_price, currencyCode)}", '{cartView && item.unit_price == null ? "—" : getLocaleAmount(item.unit_price, currencyCode)}');
  item = once(item, "{getLocaleAmount(item.subtotal || 0, currencyCode)}", '{cartView && item.subtotal == null ? "—" : getLocaleAmount(item.subtotal || 0, currencyCode)}');
  return source.slice(0, start) + item + source.slice(end) + "\nexport { Item as CartSummaryItem, Cost as CartSummaryCost };\n";
}
