/** The B2B configuration form edits dates and Company availability, not native
 * personal-group rules. Omit the full replacement unless removal is explicit.
 * Company-managed rules remain owned by the audience API/server middleware. */
export function priceListConfigurationRules(
  space: "b2b" | "b2c",
  current: Record<string, string[]> | null | undefined,
  customerGroupIds: string[],
  removeLegacy: boolean,
): Record<string, string[]> | undefined {
  if (space === "b2b" && !removeLegacy) return undefined
  const rules = { ...current }
  if (space === "b2c" && customerGroupIds.length) rules["customer.groups.id"] = customerGroupIds
  else delete rules["customer.groups.id"]
  for (const key of ["company_id", "company_group_ids", "company_audience", "commerce_type"]) delete rules[key]
  return rules
}
