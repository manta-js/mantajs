/** Core and optional suite plugins own the settings pages in both Admins. Dashboard only groups the
 * permitted entries, leaving Medusa's General and unrelated extensions intact. */
export function placeCommerceSettings<T extends { to: string }>(
  general: T[],
  extensions: T[],
): { general: T[]; b2b: T[]; extensions: T[] } {
  const path = (entry: T) => entry.to.replace(/\/+$/, "")
  const isB2B = (entry: T) => ["/settings/company-commerce", "/settings/company-access", "/settings/quotation", "/settings/sales-proposals", "/settings/purchase-rules", "/settings/company-credit", "/settings/lists", "/settings/approvals"].includes(path(entry)) || path(entry).startsWith("/settings/b2b/")
  const entries = [...extensions, ...general].filter(isB2B)
  const unique = [...new Map(entries.map(entry => [path(entry), entry])).values()]
  const rank = (entry: T) => path(entry) === "/settings/company-commerce" ? 0 : path(entry) === "/settings/company-access" ? 1 : 2
  return {
    general: general.filter(entry => !isB2B(entry)),
    b2b: unique.sort((a, b) => rank(a) - rank(b)),
    extensions: extensions.filter(entry => !isB2B(entry)),
  }
}
