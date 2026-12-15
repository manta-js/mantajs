/** Native table URLs use q/order/offset and per-collection prefixes for embedded lists. */
export function remoteTablePrefix(path: string, collection: string, explicit?: string) {
  if (explicit !== undefined) return explicit || undefined;
  const [base, search] = path.split("?");
  const top = `/admin/b2b/${collection.replaceAll("_", "-")}`;
  return base === top && !search ? undefined : collection;
}
export function nativeFilterKey(prefix: string | undefined, key: string) {
  return prefix ? `${prefix}_${key}` : key;
}
export function remoteTableQuery(params: URLSearchParams, prefix: string | undefined, filters: readonly { key: string; type?: string; multiple?: boolean }[], orderBy: readonly { key: string }[], search: boolean) {
  const read = (key: string) => params.get(nativeFilterKey(prefix, key));
  const offset = Number(read("offset") || 0);
  const query: Record<string, string | number> = { limit: 20, offset: Number.isSafeInteger(offset) && offset >= 0 ? offset : 0 };
  if (search && read("q")) query.q = read("q")!;
  const order = read("order");
  if (order && orderBy.some(item => item.key === order.replace(/^-/, ""))) query.order = order;
  for (const filter of filters) {
    const value = read(filter.key);
    if (!value) continue;
    if (filter.type === "date" || filter.type === "number") {
      let comparison: unknown;
      try { comparison = JSON.parse(value); } catch { continue; }
      if (!comparison || typeof comparison !== "object" || Array.isArray(comparison)) continue;
      for (const [operator, boundary] of Object.entries(comparison)) {
        if (!["$gte", "$lte", "$gt", "$lt", "$eq"].includes(operator)) continue;
        if (filter.type === "date" && typeof boundary === "string" && Number.isFinite(Date.parse(boundary))) query[`${filter.key}[${operator}]`] = boundary;
        if (filter.type === "number" && typeof boundary === "number" && Number.isFinite(boundary)) query[`${filter.key}[${operator}]`] = boundary;
      }
    } else if (filter.multiple) {
      value.split(",").filter(Boolean).forEach((item, index) => { query[`${filter.key}[${index}]`] = item; });
    } else query[filter.key] = value;
  }
  return query;
}
/** Retain existing deep links while moving from UI4 JSON state to the native query controls. */
export function migrateRemoteTableQuery(params: URLSearchParams, collection: string, prefix: string | undefined, filterKeys: readonly string[], sortKeys: readonly string[], initialDefaults?: Readonly<Record<string, string>>): URLSearchParams | null {
  // Only a route's first-entry initializer supplies defaults. Native filter
  // changes and Clear all call this without defaults and remain user-controlled.
  if (initialDefaults) {
    const migrated = migrateRemoteTableQuery(params, collection, prefix, filterKeys, sortKeys);
    const initial = migrated ?? new URLSearchParams(params);
    let added = false;
    for (const [key, value] of Object.entries(initialDefaults)) {
      const name = nativeFilterKey(prefix, key);
      if (filterKeys.includes(key) && value && !initial.has(name)) {
        initial.set(name, value);
        added = true;
      }
    }
    if (added) initial.delete(nativeFilterKey(prefix, "offset"));
    return added || migrated ? initial : null;
  }
  const legacy = params.get(`table:${collection}`);
  if (!legacy) return null;
  let saved: Record<string, any>;
  try { saved = JSON.parse(legacy); if (!saved || typeof saved !== "object" || Array.isArray(saved)) return null; } catch { return null; }
  const next = new URLSearchParams(params);
  const write = (key: string, value: string) => { const name = nativeFilterKey(prefix, key); if (!next.has(name)) next.set(name, value); };
  if (typeof saved.search === "string" && saved.search) write("q", saved.search);
  if (Number.isSafeInteger(saved.pageIndex) && saved.pageIndex > 0 && saved.pageIndex <= Math.floor(Number.MAX_SAFE_INTEGER / 20)) write("offset", String(saved.pageIndex * 20));
  if (saved.sorting && sortKeys.includes(saved.sorting.id)) write("order", `${saved.sorting.desc === true ? "-" : ""}${saved.sorting.id}`);
  for (const key of filterKeys) {
    const value = saved.filtering?.[key];
    if (typeof value === "string") write(key, value);
    else if (Array.isArray(value) && value.every(item => typeof item === "string")) write(key, value.join(","));
  }
  next.delete(`table:${collection}`);
  return next;
}
