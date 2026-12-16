import { coreLabel } from "../i18n/core-labels";
import { ReactNode, useEffect, useState } from "react";
import {
  Button,
  Container,
  Heading,
  Text,
  type DataTableColumnDef,
  type DataTableFilter,
} from "@medusajs/ui";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { query, Row, useResource } from "../lib/api";
import { NativeRemoteTable } from "../commerce/screens";
import { remoteTablePrefix, remoteTableQuery, migrateRemoteTableQuery } from "../commerce/native-remote-table-query";
import {
  hasPortfolioList,
  accountManagerFilter,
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
export type NativeRemoteFilter = { key: string; label: string; type: "select" | "date" | "string" | "number"; multiple?: boolean; searchable?: boolean; options?: { label: string; value: unknown }[] };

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
  enableColumnVisibility: _enableColumnVisibility = false,
  pageSize: _pageSize = 20,
  prefix: explicitPrefix,
  queryPrefix,
  orderBy: explicitOrderBy,
  navigateTo,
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
  filters?: (DataTableFilter | NativeRemoteFilter)[];
  onRowClick?: (row: Row) => void;
  enableSearch?: boolean;
  enableSorting?: boolean;
  enableColumnVisibility?: boolean;
  pageSize?: number;
  prefix?: string;
  queryPrefix?: string;
  orderBy?: { key: string; label: string }[];
  navigateTo?: (row: Row) => string;
  emptyState?: { heading: string; description: string };
  /** Compact, route-specific controls in the native toolbar. */
  toolbar?: ReactNode;
  headingLevel?: "h1" | "h2";
}) {
  const portfolioEnabled = hasPortfolioList(path);
  const portfolio = useSalesPortfolio(portfolioEnabled);
  useTranslation();
  const [urlParams, setUrlParams] = useSearchParams();
  const prefix = remoteTablePrefix(path, collection, queryPrefix ?? explicitPrefix);
  const filterDefinitions = [...(filters ?? []), ...(portfolioEnabled ? accountManagerFilter(portfolio) : [])].map(filter => {
    const value = filter as any;
    return { ...value, key: value.key ?? value.id,
      type: ["radio", "multiselect"].includes(value.type) ? "select" : value.type,
      multiple: value.type === "multiselect" || value.multiple === true,
      ...(value.type === "radio" ? { multiple: false } : {}) };
  });
  const orderBy = explicitOrderBy ?? (enableSorting ? columns.flatMap((column: any) => {
    const key = column.id ?? column.accessorKey;
    const label = column.meta?.___sortMetaData?.sortLabel ?? column.header;
    return column.enableSorting && typeof key === "string" && typeof label === "string" ? [{ key, label }] : [];
  }) : []);
  const migration = migrateRemoteTableQuery(urlParams, collection, prefix, filterDefinitions.map(filter => filter.key), orderBy.map(item => item.key));
  useEffect(() => { if (migration) setUrlParams(migration, { replace: true }); }, [migration?.toString(), setUrlParams]);
  const activeParams = { ...remoteTableQuery(migration ?? urlParams, prefix, filterDefinitions, orderBy, enableSearch), ...(portfolioEnabled ? portfolio.query : {}) };
  // Fixed ownership parameters in an embedded resource path cannot be replaced by URL filters.
  for (const key of new URLSearchParams(path.split("?")[1] || "").keys()) delete activeParams[key];
  const suffix = query({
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
  const cacheScope = JSON.stringify([path, collection, portfolioEnabled ? portfolio.query : null]);
  const [previous, setPrevious] = useState<{ scope: string; data: Record<string, any> } | null>(null);
  useEffect(() => { if (resource.data) setPrevious({ scope: cacheScope, data: resource.data }); }, [resource.data, cacheScope]);
  // Native query controls stay mounted while q/order/page requests are pending.
  // A different fixed Company/portfolio never reuses the previous scope's rows.
  const data = resource.data ?? (previous?.scope === cacheScope ? previous.data : null);
  const rows = (data?.[collection] || []) as Row[];
  const { limit: _limit, offset, ...queryFilters } = activeParams;
  const queryObject = { ...queryFilters, ...(Number(offset) > 0 ? { offset } : {}) };
  const nativeColumns = portfolio.context && ["companies", "orders"].includes(collection)
    ? [...columns, ...salesPortfolioColumns(collection === "orders")] : columns;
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
          {typeof actions === "function" ? actions(activeParams) : actions}
        </div>
      </div>
      {portfolio.error ? (
        <ErrorState message={portfolio.error} retry={portfolio.refresh} />
      ) : resource.error ? (
        <ErrorState message={resource.error} retry={resource.refresh} />
      ) : (
        <>
          {toolbar && <div className="px-6 pt-4">{toolbar}</div>}
          <NativeRemoteTable rows={rows} count={data?.count ?? rows.length} loading={!data && (resource.loading || portfolio.loading || !!migration)}
            columns={nativeColumns} afterFilter={portfolioEnabled && portfolio.context && !portfolio.context.restricted ? <SalesPortfolioFilter state={portfolio} /> : undefined} filters={filterDefinitions} orderBy={orderBy.length ? orderBy : undefined} prefix={prefix}
            queryObject={queryObject} search={enableSearch} onRowClick={onRowClick} navigateTo={navigateTo}
            emptyState={{ title: emptyState?.heading ?? coreLabel("No items to display"), message: emptyState?.description ?? coreLabel("New items will appear here.") }} />
        </>
      )}
    </Container>
  );
}
