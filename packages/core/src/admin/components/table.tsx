import { coreLabel } from "../i18n/core-labels";
import { ReactNode, useEffect } from "react";
import {
  Button,
  Container,
  DataTable,
  Heading,
  Text,
  useDataTable,
  type DataTableColumnDef,
  type DataTableFilter,
  type DataTableFilteringState,
  type DataTableSortingState,
} from "@medusajs/ui";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { query, Row, useResource } from "../lib/api";
import {
  hasPortfolioList,
  SalesPortfolioFilter,
  salesPortfolioColumns,
  useSalesPortfolio,
} from "../lib/sales-portfolio";

export function ErrorState({
  message,
  retry,
}: {
  message: string;
  retry: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex items-center justify-between gap-4 px-6 py-4"
    >
      <Text size="small" className="text-ui-fg-error">
        {message}
      </Text>
      <Button size="small" variant="secondary" onClick={retry}>{coreLabel("Retry")}</Button>
    </div>
  );
}
export function RemoteTable({
  path,
  collection,
  columns,
  title,
  description,
  actions,
  refreshKey = 0,
  filters,
  onRowClick,
  enableSearch = true,
  enableSorting = false,
  enableColumnVisibility = false,
  pageSize = 10,
  emptyState,
  toolbar,
  headingLevel = "h2",
}: {
  path: string;
  collection: string;
  columns: DataTableColumnDef<Row, any>[];
  title: string;
  description?: string;
  actions?: ReactNode | ((params: Readonly<Record<string, unknown>>) => ReactNode);
  refreshKey?: number;
  filters?: DataTableFilter[];
  onRowClick?: (row: Row) => void;
  enableSearch?: boolean;
  enableSorting?: boolean;
  enableColumnVisibility?: boolean;
  pageSize?: number;
  emptyState?: { heading: string; description: string };
  /** Compact, route-specific controls in the native toolbar. */
  toolbar?: ReactNode;
  headingLevel?: "h1" | "h2";
}) {
  const portfolioEnabled = hasPortfolioList(path);
  const portfolio = useSalesPortfolio(portfolioEnabled);
  useTranslation();
  const [urlParams, setUrlParams] = useSearchParams();
  const stateKey = `table:${collection}`;
  let saved: Record<string, any> = {};
  try { const value = JSON.parse(urlParams.get(stateKey) || "{}"); if (value && typeof value === "object" && !Array.isArray(value)) saved = value; } catch { /* malformed URL uses defaults */ }
  const pageIndex = Number(saved.pageIndex);
  const pagination = { pageIndex: Number.isSafeInteger(pageIndex) && pageIndex >= 0 && pageIndex <= Math.floor(Number.MAX_SAFE_INTEGER / pageSize) ? pageIndex : 0, pageSize };
  const search = enableSearch && typeof saved.search === "string" ? saved.search : "";
  const sorting: DataTableSortingState | null = enableSorting && saved.sorting && typeof saved.sorting.id === "string" && columns.some(column => (column.id ?? ("accessorKey" in column ? column.accessorKey : undefined)) === saved.sorting.id && column.enableSorting) ? { id: saved.sorting.id, desc: saved.sorting.desc === true } : null;
  const allowedFilters = new Set((filters || []).map(filter => filter.id));
  const filtering: DataTableFilteringState = saved.filtering && !Array.isArray(saved.filtering) && typeof saved.filtering === "object"
    ? Object.fromEntries(Object.entries(saved.filtering).filter(([key]) => allowedFilters.has(key))) : {};
  const columnVisibility: Record<string, boolean> = saved.columns && !Array.isArray(saved.columns) && typeof saved.columns === "object" ? saved.columns : {};
  const patchState = (patch: Record<string, unknown>) => setUrlParams(previous => {
    let state: Record<string, unknown> = {};
    try { const value = JSON.parse(previous.get(stateKey) || "{}"); if (value && typeof value === "object" && !Array.isArray(value)) state = value; } catch { /* defaults */ }
    const next = new URLSearchParams(previous);
    next.set(stateKey, JSON.stringify({ ...state, ...patch }));
    return next;
  }, { replace: true });
  const setPagination = (value: typeof pagination | ((previous: typeof pagination) => typeof pagination)) => {
    const next = typeof value === "function" ? value(pagination) : value;
    patchState({ pageIndex: next.pageIndex });
  };
  const activeParams = {
    q: search,
    ...(portfolioEnabled ? portfolio.query : {}),
    ...(enableSorting && sorting?.id
      ? { order: `${sorting.desc ? "-" : ""}${sorting.id}` }
      : {}),
    ...Object.fromEntries(
      Object.entries(filtering).map(([key, value]) => [
        key,
        Array.isArray(value) ? value[0] : value,
      ]),
    ),
  };
  const suffix = query({
    limit: pagination.pageSize,
    offset: pagination.pageIndex * pagination.pageSize,
    ...activeParams,
  });
  useEffect(() => {
    if (collection !== "orders" || !portfolio.context) return;
    const values = new URLSearchParams(path.split("?")[1] || "");
    new URLSearchParams(suffix).forEach((value, key) => values.set(key, value));
    values.delete("limit");
    values.delete("offset");
    try {
      sessionStorage.setItem(
        `manta:order-export:${portfolio.context.user_id}`,
        values.toString(),
      );
    } catch {
      /* Export also works with URL parameters when storage is disabled. */
    }
  }, [collection, path, suffix, portfolio.context]);
  const resource = useResource(
    portfolio.loading || portfolio.error
      ? null
      : path + (path.includes("?") ? "&" : "?") + suffix,
    refreshKey,
  );
  const rows = (resource.data?.[collection] || []) as Row[];
  const instance = useDataTable<Row>({
    data: rows,
    columns:
      portfolio.context && ["companies", "orders"].includes(collection)
        ? [...columns, ...salesPortfolioColumns(collection === "orders")]
        : columns,
    getRowId: (row) => row.id,
    rowCount: resource.data?.count ?? rows.length,
    isLoading: resource.loading || portfolio.loading,
    pagination: { state: pagination, onPaginationChange: setPagination },
    ...(enableSearch
      ? {
          search: {
            state: search,
            onSearchChange: (value: string) => {
              patchState({ search: value, pageIndex: 0 });
            },
          },
        }
      : {}),
    ...(filters
      ? {
          filters,
          filtering: {
            state: filtering,
            onFilteringChange: (value: DataTableFilteringState) => {
              patchState({ filtering: value, pageIndex: 0 });
            },
          },
        }
      : {}),
    ...(enableSorting
      ? {
          sorting: {
            state: sorting,
            onSortingChange: (value: DataTableSortingState) => {
              patchState({ sorting: value, pageIndex: 0 });
            },
          },
        }
      : {}),
    ...(enableColumnVisibility
      ? {
          columnVisibility: {
            state: columnVisibility,
            onColumnVisibilityChange: value => patchState({ columns: value }),
          },
        }
      : {}),
    ...(onRowClick
      ? {
          onRowClick: (event, row) => {
            if (
              !(event.target as HTMLElement).closest("button,a,[role=menuitem]")
            )
              onRowClick(row);
          },
        }
      : {}),
  });
  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between gap-4 px-6 py-4">
        <div>
          <Heading level={headingLevel}>{coreLabel(title)}</Heading>
          {description && (
            <Text size="small" className="text-ui-fg-subtle">
              {description}
            </Text>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <SalesPortfolioFilter
            state={{
              ...portfolio,
              select: (value) => {
                portfolio.select(value);
                setPagination((p) => ({ ...p, pageIndex: 0 }));
              },
            }}
          />
          {typeof actions === "function" ? actions(activeParams) : actions}
        </div>
      </div>
      {portfolio.error ? (
        <ErrorState message={portfolio.error} retry={portfolio.refresh} />
      ) : resource.error ? (
        <ErrorState message={resource.error} retry={resource.refresh} />
      ) : (
        <DataTable instance={instance}>
          {(enableSearch ||
            filters ||
            enableSorting ||
            enableColumnVisibility || toolbar) && (
            <DataTable.Toolbar translations={{ clearAll: coreLabel("Clear all"), sort: coreLabel("Sort"), columns: coreLabel("Columns") }}>
              {toolbar}
              {filters && <DataTable.FilterMenu tooltip={coreLabel("Filter")} />}
              {enableSorting && <DataTable.SortingMenu tooltip={coreLabel("Sort")} />}
              {enableSearch && (
                <DataTable.Search
                  placeholder={`${coreLabel("Search")} ${coreLabel(title).toLowerCase()}`}
                />
              )}
              {enableColumnVisibility && (
                <div className="ml-auto">
                  <DataTable.ColumnVisibilityMenu tooltip={coreLabel("Columns")} />
                </div>
              )}
            </DataTable.Toolbar>
          )}
          <div className="overflow-x-auto">
            <DataTable.Table
              emptyState={{
                empty: {
                  heading: emptyState?.heading ?? coreLabel("No {{name}} yet", { name: coreLabel(title).toLowerCase() }),
                  description: emptyState?.description ?? coreLabel("New {{name}} will appear here.", { name: coreLabel(title).toLowerCase() }),
                },
                filtered: {
                  heading: coreLabel("No results"),
                  description: coreLabel("Try a different search or filter."),
                },
              }}
            />
          </div>
          <DataTable.Pagination translations={{
            of: coreLabel("of"), results: coreLabel("results"), pages: coreLabel("pages"),
            prev: coreLabel("Prev"), next: coreLabel("Next"),
          }} />
        </DataTable>
      )}
    </Container>
  );
}
