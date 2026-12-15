import type { DataTableFilteringState, DataTableSortingState } from "@medusajs/ui";
type TableState = {
  pageIndex: number;
  search: string;
  sorting: DataTableSortingState | null;
  filtering: DataTableFilteringState;
  columns: Record<string, boolean>;
};
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
function savedState(params: URLSearchParams, collection: string): Record<string, unknown> {
  try { const value = JSON.parse(params.get(`table:${collection}`) || "{}"); return record(value) ? value : {}; }
  catch { return {}; }
}
/** A table owns its URL key; sibling sections and navigation parameters stay untouched. */
export function readTableState(params: URLSearchParams, collection: string): TableState {
  const value = savedState(params, collection);
  return {
    pageIndex: Number.isSafeInteger(value.pageIndex) && Number(value.pageIndex) >= 0 ? Number(value.pageIndex) : 0,
    search: typeof value.search === "string" ? value.search : "",
    sorting: record(value.sorting) && typeof value.sorting.id === "string" && typeof value.sorting.desc === "boolean" ? { id: value.sorting.id, desc: value.sorting.desc } : null,
    filtering: record(value.filtering) ? Object.fromEntries(Object.entries(value.filtering).filter(([, item]) => item === null || typeof item === "string" || Array.isArray(item) && item.every(part => typeof part === "string"))) : {},
    columns: record(value.columns) ? Object.fromEntries(Object.entries(value.columns).filter(([, item]) => typeof item === "boolean")) as Record<string, boolean> : {},
  };
}
export function patchTableState(params: URLSearchParams, collection: string, patch: Partial<TableState>) {
  const next = new URLSearchParams(params);
  next.set(`table:${collection}`, JSON.stringify({ ...readTableState(params, collection), ...patch }));
  return next;
}
