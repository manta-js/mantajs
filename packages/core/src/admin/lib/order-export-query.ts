/** The native list stores its selection in the URL. Old session-storage filters
 * must not reappear after a merchant clears them from the table. */
export function orderExportQuery(params: URLSearchParams, portfolio: Record<string, string>) {
  const query = new URLSearchParams(params);
  for (const key of ["portfolio", "sales_representative_id", "unassigned", "limit", "offset"]) query.delete(key);
  for (const [key, value] of Object.entries(portfolio)) query.set(key, value);
  query.set("format", "csv");
  return query;
}
