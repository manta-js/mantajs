/** Preserve native filters but fix Company ownership after URL-derived parameters. */
export function fixedCompanyOrderQuery<T extends Record<string, unknown>>(params: T, companyId: string): T & { company_id: string } {
  if (!companyId.trim()) throw Error("A Company is required for its Orders section");
  return { ...params, company_id: companyId };
}
export function companyOrderExportPath(params: Record<string, unknown>, companyId: string) {
  const { offset: _offset, limit: _limit, ...filters } = fixedCompanyOrderQuery(params, companyId);
  const query = new URLSearchParams(Object.entries(filters)
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .map(([key, value]) => [key, String(value)]));
  return `/b2b/companies/${encodeURIComponent(companyId)}/export?${query}`;
}
