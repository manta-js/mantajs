/** Core owns the Commerce page in both Admins. Dashboard only places its
 * registered extension entry in General, without a second form or route. */
export function placeCommerceSettings<T extends { to: string }>(
  general: T[],
  extensions: T[],
): { general: T[]; extensions: T[] } {
  const isCommerce = (entry: T) => entry.to.replace(/\/+$/, "") === "/settings/company-commerce"
  const commerce = extensions.find(isCommerce)
  return {
    general: commerce ? [commerce, ...general.filter((entry) => !isCommerce(entry))] : general,
    extensions: extensions.filter((entry) => !isCommerce(entry)),
  }
}
