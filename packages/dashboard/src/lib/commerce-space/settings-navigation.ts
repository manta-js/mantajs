/** Core supplies the fallback screen for native Medusa Admin. Manta Dashboard
 * already owns the same setting, so only its primary Commerce entry is shown. */
export function filterCommerceSettingsExtensions<T extends { to: string }>(
  extensions: T[],
  hasCommerceEntry: boolean,
): T[] {
  return hasCommerceEntry
    ? extensions.filter((entry) => entry.to.replace(/\/+$/, "") !== "/settings/company-commerce")
    : extensions
}
