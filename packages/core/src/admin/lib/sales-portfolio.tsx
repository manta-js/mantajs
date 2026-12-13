import { coreLabel, useCoreLocale } from "../i18n/core-labels";
import { probeSalesCapability } from "./sales-capability";
import { useEffect, useState } from "react";
import { Badge, Select, Text, createDataTableColumnHelper } from "@medusajs/ui";
import { useLocation, useSearchParams } from "react-router-dom";
import { api, type Row } from "./api";
import { portfolioQuery, resolvePortfolioSelection } from "./sales-selection";

export type SalesContext = {
  installed: boolean;
  user_id: string;
  restricted: boolean;
  profile: null | {
    user_id: string;
    mode: "open" | "restricted";
    active: boolean;
  };
};
export const hasPortfolioList = (path: string) =>
  /^\/admin\/b2b\/(companies|orders|buyers|draft-orders|quote-requests|sales-proposals)(?:\?|$)/.test(
    path,
  );

export function useSalesPortfolio(enabled = true) {
  const [context, setContext] = useState<SalesContext | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [representatives, setRepresentatives] = useState<Row[]>([]);
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    setLoading(true);
    setError("");
    // Only the route's absence is shared. A successful response stays in this
    // effect; another mounted screen/session always fetches its own context.
    let ownRequest: Promise<SalesContext> | undefined;
    probeSalesCapability(() => ownRequest = api<SalesContext>("/admin/b2b/sales-representative-context"))
      .then(async available => {
        if (!live || !available) return null;
        return await (ownRequest ?? api<SalesContext>("/admin/b2b/sales-representative-context"));
      })
      .then(async (value) => {
        if (!live) return;
        setContext(value);
        if (!value) return;
        if (!value.restricted) {
          const people: Row[] = [];
          for (let offset = 0; live; offset += 100) {
            const result = await api(
              `/admin/b2b/sales-representatives?limit=100&offset=${offset}`,
            );
            const page: Row[] = result.sales_representatives || [];
            people.push(...page);
            if (page.length < 100 || offset + page.length >= result.count)
              break;
          }
          if (live) setRepresentatives(people);
        }
      })
      .catch((cause) => {
        if (!live) return;
        if (cause.status === 404 || cause.statusCode === 404) setContext(null);
        else setError(cause.message || coreLabel("The portfolio could not be loaded."));
      })
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [enabled, revision]);
  const storageKey = context ? `manta:portfolio:${context.user_id}` : "";
  let remembered = "";
  try {
    remembered = storageKey ? sessionStorage.getItem(storageKey) || "" : "";
  } catch {
    /* Browser storage is optional. */
  }
  const selected = resolvePortfolioSelection(context, params, remembered);
  const select = (value: string) => {
    const next = new URLSearchParams(params);
    next.delete("sales_representative_id");
    next.delete("unassigned");
    next.delete("portfolio");
    next.delete("offset");
    if (value.startsWith("user:"))
      next.set("sales_representative_id", value.slice(5));
    else if (value === "unassigned") next.set("unassigned", "true");
    else next.set("portfolio", value);
    setParams(next, { replace: true });
    try {
      if (storageKey) sessionStorage.setItem(storageKey, value);
    } catch {
      /* Browser storage is optional. */
    }
  };
  const query = portfolioQuery(context, selected);
  return {
    context,
    loading: enabled && loading,
    error: enabled ? error : "",
    representatives,
    selected,
    select,
    query,
    refresh: () => setRevision((n) => n + 1),
  };
}

export function SalesPortfolioFilter({
  state,
}: {
  state: ReturnType<typeof useSalesPortfolio>;
}) {
  useCoreLocale();
  const orders = /^\/b2b\/orders(?:\/|$)/.test(useLocation().pathname);
  if (!state.context) return null;
  if (state.context.restricted) return <Badge color="blue">{coreLabel("My portfolio")}</Badge>;
  return (
    <div className="flex items-center gap-2">
      <Text size="small" className="text-ui-fg-subtle">
        {coreLabel("Portfolio")}
      </Text>
      <Select value={state.selected} onValueChange={state.select}>
        <Select.Trigger className="w-56" aria-label={coreLabel("Portfolio")}>
          <Select.Value />
        </Select.Trigger>
        <Select.Content>
          <Select.Item value="mine">{coreLabel(orders ? "My orders" : "My companies")}</Select.Item>
          <Select.Item value="all">{coreLabel(orders ? "All orders" : "All companies")}</Select.Item>
          <Select.Item value="unassigned">{coreLabel(orders ? "Unassigned orders" : "Unassigned companies")}</Select.Item>
          {state.representatives.map((row) => (
            <Select.Item key={row.user_id} value={`user:${row.user_id}`}>
              {representativeName(row.user || row)}
            </Select.Item>
          ))}
        </Select.Content>
      </Select>
    </div>
  );
}

export function representativeName(person: Record<string, any> = {}) {
  return (
    person.name ||
    [person.first_name, person.last_name].filter(Boolean).join(" ") ||
    person.email ||
    coreLabel("Former representative")
  );
}
export function SalesRepresentativesCell({
  row,
  historical = false,
}: {
  row: Row;
  historical?: boolean;
}) {
  useCoreLocale();
  const attribution =
    row.sales_attribution || row.b2b_context?.snapshot?.sales_attribution;
  const representatives = historical
    ? attribution?.representatives
    : row.sales_representatives;
  if (!Array.isArray(representatives) || !representatives.length)
    return (
      <span className="text-ui-fg-subtle">
        {coreLabel(historical ? "Unknown" : "Unassigned")}
      </span>
    );
  return (
    <span
      title={representatives
        .map((person: Row) => {
          const origins = (person.origins || [])
            .map((origin: Row) =>
              origin.type === "direct"
                ? coreLabel("Direct")
                : coreLabel("Via {{name}}", { name: origin.name || coreLabel("Company group") }),
            )
            .join(", ");
          return `${representativeName(person)}${origins ? `: ${origins}` : ""}`;
        })
        .join("; ")}
    >
      {representatives.map(representativeName).join(", ")}
    </span>
  );
}
export function salesPortfolioColumns(
  historical = false,
  historicalLabel = "Attribution at sale",
) {
  const helper = createDataTableColumnHelper<Row>();
  return [
    helper.accessor("sales_representatives", {
      header: coreLabel("Sales representatives"),
      cell: ({ row }) => <SalesRepresentativesCell row={row.original} />,
    }),
    ...(historical
      ? [
          helper.accessor("sales_attribution", {
            header: coreLabel(historicalLabel),
            cell: ({ row }) => (
              <SalesRepresentativesCell row={row.original} historical />
            ),
          }),
        ]
      : []),
  ];
}

/** Optional Company/Company Group panel. The dedicated plugin owns the routes and data. */
export function SalesAssignmentSection({
  kind,
  id,
}: {
  kind: "companies" | "company-groups";
  id: string;
}) {
  useCoreLocale();
  const portfolio = useSalesPortfolio();
  const [rows, setRows] = useState<Row[]>([]);
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const path = `/admin/b2b/${kind}/${id}/sales-representatives`;
  useEffect(() => {
    if (!portfolio.context) return;
    let live = true;
    setLoading(true);
    setError("");
    api(path)
      .then((value) => live && setRows(value.sales_representatives || []))
      .catch((cause) => live && setError(cause.message))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [path, portfolio.context, version]);
  if (!portfolio.context) return null;
  const mutate = async (userId?: string) => {
    setBusy(true);
    setError("");
    try {
      await api(
        userId ? `${path}/${userId}` : path,
        userId ? "DELETE" : "POST",
        userId ? undefined : { user_id: selected },
      );
      setSelected("");
      setVersion((n) => n + 1);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section
      className="bg-ui-bg-base shadow-elevation-card-rest rounded-lg"
      aria-label={coreLabel("Sales representatives")}
    >
      <div className="flex flex-col gap-2 px-6 py-4">
        <Text weight="plus">{coreLabel("Sales representatives")}</Text>
        <Text size="small" className="text-ui-fg-subtle">
          {kind === "companies"
            ? coreLabel("Direct and inherited portfolio assignments.")
            : coreLabel("Members of this group are included in each assigned portfolio.")}
        </Text>
      </div>
      {error && (
        <div role="alert" className="px-6 py-3">
          <Text size="small" className="text-ui-fg-error">
            {error}
          </Text>
          <button
            type="button"
            className="text-ui-fg-interactive text-sm"
            onClick={() => setVersion((n) => n + 1)}
          >
            {coreLabel("Retry")}
          </button>
        </div>
      )}
      {loading ? (
        <div
          aria-busy="true"
          className="bg-ui-bg-subtle mx-6 mb-4 h-10 animate-pulse rounded-md"
        />
      ) : (
        <div className="flex flex-col gap-3 px-6 pb-4">
          {!rows.length && (
            <Text size="small" className="text-ui-fg-subtle">
              {coreLabel("No representatives assigned.")}
            </Text>
          )}
          {rows.map((row) => {
            const origins = row.origins || [{ type: "direct" }];
            const direct = origins.some(
              (origin: Row) => origin.type === "direct",
            );
            return (
              <div
                key={row.user_id || row.id}
                className="flex items-center justify-between gap-3"
              >
                <div>
                  <Text size="small">
                    {representativeName(row.user || row)}
                  </Text>
                  <Text size="small" className="text-ui-fg-subtle">
                    {origins
                      .map((origin: Row) =>
                        origin.type === "direct"
                          ? coreLabel("Direct")
                          : coreLabel("Via {{name}}", { name: origin.name || origin.group_name || coreLabel("Company group") }),
                      )
                      .join(", ")}
                  </Text>
                </div>
                {!portfolio.context?.restricted && direct && (
                  <button
                    type="button"
                    className="text-ui-fg-interactive text-sm disabled:opacity-50"
                    disabled={busy}
                    onClick={() => mutate(row.user_id)}
                  >
                    {coreLabel("Remove")}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
      {!portfolio.context.restricted && (
        <div className="flex flex-wrap items-center gap-3 px-6 pb-4">
          <Select value={selected} onValueChange={setSelected}>
            <Select.Trigger aria-label={coreLabel("Assign representative")} className="w-56">
              <Select.Value placeholder={coreLabel("Select representative")} />
            </Select.Trigger>
            <Select.Content>
              {portfolio.representatives
                .filter((row) => row.active)
                .map((row) => (
                  <Select.Item key={row.user_id} value={row.user_id}>
                    {representativeName(row.user || row)}
                  </Select.Item>
                ))}
            </Select.Content>
          </Select>
          <button
            type="button"
            className="text-ui-fg-interactive text-sm disabled:opacity-50"
            disabled={!selected || busy}
            onClick={() => mutate()}
          >
            {coreLabel("Assign representative")}
          </button>
        </div>
      )}
    </section>
  );
}
