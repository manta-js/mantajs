/** Match the native list's visible URL filters. Hidden portfolio preferences and
 * page bounds never widen or narrow a CSV independently of the displayed list. */
export function orderExportQuery(params: URLSearchParams) {
  const query = new URLSearchParams(params);
  for (const key of ["portfolio", "sales_representative_id", "unassigned", "limit", "offset"]) query.delete(key);
  query.set("format", "csv");
  return query;
}
