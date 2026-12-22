import { salesIntent } from "../lib/table-state";
import { NativeTableFilterMenu } from "@mantajs/core/admin-filter-menu";
import { ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { readTableState, patchTableState } from "../lib/table-state";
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
import { query, Row, useResource } from "../lib/api";
import {
  hasPortfolioList,
  SalesPortfolioFilter,
  salesPortfolioColumns,
  useSalesPortfolio,
} from "@mantajs/core/admin-sales";

export function ErrorState({
  message,
  retry,
}: {
  message: string;
  retry: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      role="alert"
      className="flex items-center justify-between gap-4 px-6 py-4"
    >
      <Text size="small" className="text-ui-fg-error">
        {message}
      </Text>
      <Button size="small" variant="secondary" onClick={retry}>
        {t("b2b.negotiations.retry", "Retry")}
      </Button>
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
  defaultColumnVisibility = {},
  pageSize = 10,
  wrapRows,
}: {
  path: string;
  collection: string;
  columns: DataTableColumnDef<Row, any>[];
  title: string;
  description?: string;
  actions?: ReactNode;
  refreshKey?: number;
  filters?: DataTableFilter[];
  onRowClick?: (row: Row) => void;
  enableSearch?: boolean;
  enableSorting?: boolean;
  enableColumnVisibility?: boolean;
  defaultColumnVisibility?: Record<string, boolean>;
  pageSize?: number;
  wrapRows?: (rows: Row[], table: ReactNode) => ReactNode;
}) {
  const portfolioEnabled = hasPortfolioList(path);
  const portfolio = useSalesPortfolio(portfolioEnabled);
  const { t } = useTranslation();
  const [urlParams, setUrlParams] = useSearchParams();
  const state = readTableState(urlParams, collection);
  const pagination = { pageIndex: state.pageIndex, pageSize };
  const { search, sorting, filtering, columns: columnVisibility } = state;
  const patchState = (patch: Parameters<typeof patchTableState>[2]) => setUrlParams(previous => patchTableState(previous, collection, patch), { replace: true });
  const setPagination = (value: typeof pagination | ((previous: typeof pagination) => typeof pagination)) => {
    const next = typeof value === "function" ? value(pagination) : value;
    patchState({ pageIndex: next.pageIndex });
  };
  const suffix = query({
    limit: pagination.pageSize,
    offset: pagination.pageIndex * pagination.pageSize,
    q: search,
    ...(collection === "sales_proposals" ? { intent: salesIntent(urlParams) } : {}),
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
  });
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
      portfolio.context &&
      collection === "sales_proposals"
        ? [
            ...columns,
            ...salesPortfolioColumns(true, t("b2b.negotiations.attribution")),
          ]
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
            state: { ...defaultColumnVisibility, ...columnVisibility },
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
  const table = (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between gap-4 px-6 py-4">
        <div>
          <Heading level="h2">{title}</Heading>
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
          {actions}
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
            enableColumnVisibility) && (
            <div className="flex flex-wrap items-center gap-2 px-6 py-3">
              {filters && (
                <div role="group" aria-label={t("b2b.negotiations.tableFilters", "Table filters")}
                  className="flex min-w-0 flex-auto flex-wrap items-center gap-2">
                  <div className="shrink-0">
                    <NativeTableFilterMenu instance={instance} label={t("b2b.negotiations.addFilter", "Add filter")} />
                  </div>
                  <div className="min-w-0 [&>div]:border-0 [&>div]:p-0 [&>div>div]:flex-wrap">
                    <DataTable.FilterBar clearAllFiltersLabel={t("b2b.negotiations.clearAll", "Clear all")} />
                  </div>
                </div>
              )}
              <div role="group" aria-label={t("b2b.negotiations.tableControls", "Table controls")} className="ms-auto flex min-w-0 items-center gap-x-2">
                {enableSearch && (
                  <DataTable.Search
                    placeholder={t("b2b.negotiations.search", { title, defaultValue: "Search {{title}}" })}
                  />
                )}
                {enableSorting && <DataTable.SortingMenu tooltip={t("b2b.negotiations.sort", "Sort")} />}
                {enableColumnVisibility && <DataTable.ColumnVisibilityMenu tooltip={t("b2b.negotiations.columns", "Columns")} />}
              </div>
            </div>
          )}
          <div className="min-w-0 overflow-x-auto [&_th]:whitespace-nowrap">
            <DataTable.Table
              emptyState={{
                empty: {
                  heading: t("b2b.negotiations.empty", { title, defaultValue: "No {{title}} yet" }),
                  description: t("b2b.negotiations.emptyDescription", { title, defaultValue: "New {{title}} will appear here." }),
                },
                filtered: {
                  heading: t("b2b.negotiations.noResults", "No results"),
                  description: t("b2b.negotiations.noResultsDescription", "Try a different search or filter."),
                },
              }}
            />
          </div>
          {(resource.data?.count ?? rows.length) > 0 && <DataTable.Pagination translations={{
            of: t("b2b.negotiations.pagination.of", "of"),
            results: t("b2b.negotiations.pagination.results", "results"),
            pages: t("b2b.negotiations.pagination.pages", "pages"),
            prev: t("b2b.negotiations.pagination.previous", "Previous"),
            next: t("b2b.negotiations.pagination.next", "Next"),
          }} />}
        </DataTable>
      )}
    </Container>
  );
  return wrapRows ? wrapRows(rows, table) : table;
}
