type CartLine = { id?: string; variant_id?: string | null; variant?: { id?: string } | null; variant_sku?: string | null; sku?: string | null; quantity?: number | string | { value: number | string } };
export function cartProductCounts(items: CartLine[] = []) {
  const references = new Set(items.map((item, index) => item.variant_id || item.variant?.id || item.variant_sku || item.sku || item.id || `line:${index}`)).size;
  const quantity = items.reduce((sum, item) => {
    const value = Number(typeof item.quantity === "object" ? item.quantity?.value : item.quantity);
    return sum + (Number.isFinite(value) && value > 0 ? value : 0);
  }, 0);
  return { references, quantity };
}
