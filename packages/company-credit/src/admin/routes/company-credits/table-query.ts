/** Preserve empty native filter chips while the user is choosing a value. */
export function creditFilterState(params: URLSearchParams): Record<string, string | null> {
  return Object.fromEntries(["company_id", "currency_code"].filter(key => params.has(key)).map(key => [key, params.get(key) || null]));
}
export function changeCreditQuery(previous: URLSearchParams, values: Record<string, string | undefined>, reset = true) {
  const next = new URLSearchParams(previous);
  if (reset) next.delete("offset");
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) next.set(key, value); else next.delete(key);
  }
  return next;
}
export function creditAccountQuery(params: URLSearchParams) {
  const raw = Number(params.get("offset") || 0);
  const offset = Number.isSafeInteger(raw) && raw >= 0 ? Math.floor(raw / 20) * 20 : 0;
  const query = new URLSearchParams({ limit: "20", offset: String(offset) });
  if (params.get("company_id")) query.set("company_id", params.get("company_id")!);
  if (params.get("currency_code")) query.set("currency_code", params.get("currency_code")!.toLowerCase());
  return query;
}
