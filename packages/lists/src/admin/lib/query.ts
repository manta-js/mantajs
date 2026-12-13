/** Native table state is encoded in the URL, so pagination/filter/search links
 * can be reloaded and shared without a second in-memory source of truth. */
export function listQuery(params: URLSearchParams) {
  const rawOffset = Number(params.get("offset"));
  const offset = Number.isSafeInteger(rawOffset) && rawOffset >= 0 ? Math.min(100000, Math.floor(rawOffset / 20) * 20) : 0;
  const query = new URLSearchParams({ limit: "20", offset: String(offset), order: params.get("order") || "-created_at" });
  for (const key of ["q", "scope", "published", "company_id", "customer_id"]) {
    const value = params.get(key);
    if (value) query.set(key, value);
  }
  return query;
}
