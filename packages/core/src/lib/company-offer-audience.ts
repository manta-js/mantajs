/** One native rule makes direct Companies OR current group memberships eligible.
 * Other native rule attributes retain their normal AND semantics. These tokens
 * are server-owned context, never authorization or a flattened member snapshot. */
export const COMPANY_AUDIENCE_ATTRIBUTE = "company_audience";
export const COMPANY_AUDIENCE_ATTRIBUTES = ["company_id", "company_group_ids", COMPANY_AUDIENCE_ATTRIBUTE] as const;

export function companyAudienceTokens(companyIds: readonly string[], groupIds: readonly string[]) {
  return [...new Set([
    ...companyIds.map(id => `company:${id}`),
    ...groupIds.map(id => `group:${id}`),
  ])];
}

/** Legacy attributes remain readable for pre-migration diagnostics. Native
 * persistence is migrated atomically; newly saved audiences use one union rule. */
export function readCompanyAudience(rules: Record<string, string[]>) {
  const tokens = rules[COMPANY_AUDIENCE_ATTRIBUTE] ?? [];
  return {
    company_ids: [...new Set([...(rules.company_id ?? []), ...tokens.filter(value => value.startsWith("company:")).map(value => value.slice(8))])],
    company_group_ids: [...new Set([...(rules.company_group_ids ?? []), ...tokens.filter(value => value.startsWith("group:")).map(value => value.slice(6))])],
  };
}
