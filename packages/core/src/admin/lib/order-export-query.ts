/** Match the visible native table selection. Paging never truncates the CSV;
 * effective tracking replaces stale URL/remembered fields, without changing
 * native search, Company, date or Region filters. */
export function orderExportQuery(params: URLSearchParams, effectiveTracking: Record<string, string> = {}) {
  const query = new URLSearchParams(params);
  for (const key of ["portfolio", "sales_representative_id", "unassigned", "limit", "offset"]) query.delete(key);
  for (const key of ["portfolio", "sales_representative_id", "unassigned"])
    if (effectiveTracking[key] !== undefined) query.set(key, effectiveTracking[key]);
  query.set("format", "csv");
  return query;
}
