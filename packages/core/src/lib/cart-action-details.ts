export function cartActionLine(line: any, before?: number, after?: number) {
  const result: Record<string, string | number> = {};
  for (const [key, value] of Object.entries({ item_id: line?.id ?? line?.item_id, variant_id: line?.variant_id, label: line?.title ?? line?.product_title ?? line?.label }))
    if (typeof value === "string" && value) result[key] = value.slice(0, key === "label" ? 500 : 100);
  for (const [key, value] of Object.entries({ quantity: line?.quantity, before_quantity: before ?? line?.before_quantity, after_quantity: after ?? line?.after_quantity }))
    if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) result[key] = value;
  return result;
}
export function cartActionDetails(details?: Record<string, unknown> | null) {
  const safe: Record<string, unknown> = {};
  for (const key of ["item_id", "variant_id", "order_id", "shipping_option_id"])
    if (typeof details?.[key] === "string") safe[key] = details[key].slice(0, 100);
  for (const key of ["quantity", "before_quantity", "after_quantity"])
    if (typeof details?.[key] === "number" && Number.isSafeInteger(details[key]) && details[key] >= 0) safe[key] = details[key];
  if (Array.isArray(details?.items)) safe.items = details.items.map(line => cartActionLine(line));
  return Object.keys(safe).length ? safe : null;
}
