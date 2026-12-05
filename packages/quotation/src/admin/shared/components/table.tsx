import { ReactNode, useState } from "react";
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
  return (
    <div
      role="alert"
      className="flex items-center justify-between gap-4 px-6 py-4"
    >
      <Text size="small" className="text-ui-fg-error">
        {message}
      </Text>
      <Button size="small" variant="secondary" onClick={retry}>
        Retry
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
  pageSize = 10,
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
  pageSize?: number;
}) {
  const portfolioEnabled = hasPortfolioList(path);
  const portfolio = useSalesPortfolio(portfolioEnabled);
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize });
  const [search, setSearch] = useState("");
  const [sorting, setSorting] = useState<DataTableSortingState | null>(null);
  const [columnVisibility, setColumnVisibility] = useState<
    Record<string, boolean>
  >({});
  const [filtering, setFiltering] = useState<DataTableFilteringState>({});
  const suffix = query({
    limit: pagination.pageSize,
    offset: pagination.pageIndex * pagination.pageSize,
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
      ["sales_proposals", "quote_requests"].includes(collection)
        ? [
            ...columns,
            ...salesPortfolioColumns(true, "Attribution at milestone"),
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
              setSearch(value);
              setPagination((p) => ({ ...p, pageIndex: 0 }));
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
              setFiltering(value);
              setPagination((p) => ({ ...p, pageIndex: 0 }));
            },
          },
        }
      : {}),
    ...(enableSorting
      ? {
          sorting: {
            state: sorting,
            onSortingChange: (value: DataTableSortingState) => {
              setSorting(value);
              setPagination((p) => ({ ...p, pageIndex: 0 }));
            },
          },
        }
      : {}),
    ...(enableColumnVisibility
      ? {
          columnVisibility: {
            state: columnVisibility,
            onColumnVisibilityChange: setColumnVisibility,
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
            <DataTable.Toolbar>
              {filters && <DataTable.FilterMenu tooltip="Filter" />}
              {enableSorting && <DataTable.SortingMenu tooltip="Sort" />}
              {enableSearch && (
                <DataTable.Search
                  placeholder={`Search ${title.toLowerCase()}`}
                />
              )}
              {enableColumnVisibility && (
                <div className="ml-auto">
                  <DataTable.ColumnVisibilityMenu tooltip="Columns" />
                </div>
              )}
            </DataTable.Toolbar>
          )}
          <div className="overflow-x-auto">
            <DataTable.Table
              emptyState={{
                empty: {
                  heading: `No ${title.toLowerCase()} yet`,
                  description: `New ${title.toLowerCase()} will appear here.`,
                },
                filtered: {
                  heading: "No results",
                  description: "Try a different search or filter.",
                },
              }}
            />
          </div>
          <DataTable.Pagination />
        </DataTable>
      )}
    </Container>
  );
}
