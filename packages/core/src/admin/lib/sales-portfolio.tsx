import { usePortfolioAvailability } from "./use-portfolio-availability";
import { ActionMenu } from "@medusajs/dashboard/components";
import { PencilSquare } from "@medusajs/icons";
import { coreLabel, useCoreLocale } from "../i18n/core-labels";
import { probeSalesCapability } from "./sales-capability";
import { useEffect, useState } from "react";
import { Badge, Button, Container, Drawer, Heading, Label, Select, Text, createDataTableColumnHelper } from "@medusajs/ui";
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
  /^\/admin\/b2b\/(companies|orders)(?:\?|$)/.test(
    path,
  );

export function useSalesPortfolio(enabled = true) {
  const availability = usePortfolioAvailability(enabled);
  enabled = availability.probe;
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
        else setError(cause.message || coreLabel("Account managers could not be loaded."));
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
    loading: availability.loading || (enabled && loading),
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
  const mine = state.context.restricted || state.selected === "mine";
  return <Button size="small" variant={mine ? "primary" : "secondary"} aria-pressed={mine} disabled={state.context.restricted} onClick={() => state.select(mine ? "all" : "mine")}>
    {coreLabel(orders ? "My orders" : "My companies")}
  </Button>;
}

/** A native Account manager filter. The API continues to enforce actor access. */
export function accountManagerFilter(state: ReturnType<typeof useSalesPortfolio>) {
  if (!state.context || state.context.restricted) return [];
  return [{ key: "sales_representative_id", type: "select" as const, label: coreLabel("Account manager"), searchable: true, multiple: false,
    options: state.representatives.map(row => ({ value: row.user_id, label: representativeName(row.user || row) })) }];
}

export function representativeName(person: Record<string, any> = {}, historical = false) {
  const name = [person.first_name, person.last_name].filter(value => typeof value === "string" && value.trim()).map(value => value.trim()).join(" ");
  if (name) return name;
  // Earlier immutable order snapshots retain a display name, not separate name
  // fields. Preserve that historical human name without exposing old ID/email fallbacks.
  if (historical && typeof person.name === "string" && person.name.trim() && person.name !== person.user_id && !person.name.includes("@")) return person.name;
  return coreLabel("Unnamed user");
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
          return `${representativeName(person, historical)}${origins ? `: ${origins}` : ""}`;
        })
        .join("; ")}
    >
      {representatives.map(person => representativeName(person, historical)).join(", ")}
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
      header: coreLabel("Account manager"),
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
  editable = false,
}: {
  kind: "companies" | "company-groups";
  id: string;
  editable?: boolean;
}) {
  useCoreLocale();
  const portfolio = useSalesPortfolio(kind === "companies");
  const [editing, setEditing] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const path = `/admin/b2b/companies/${encodeURIComponent(id)}/sales-representative`;
  useEffect(() => {
    if (!portfolio.context || kind !== "companies") return;
    let live = true;
    setLoading(true);
    setError("");
    api(path)
      .then((value) => live && setRows(value.sales_representative ? [value.sales_representative] : []))
      .catch((cause) => live && setError(cause.message))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [path, portfolio.context, version, kind]);
  if (!portfolio.context || kind !== "companies") return null;
  const mutate = async (userId?: string) => {
    setBusy(true);
    setError("");
    try {
      await api(path, "POST", { user_id: userId ? null : selected });
      setSelected("");
      setEditing(false);
      setVersion((n) => n + 1);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Container className="divide-y p-0" aria-label={coreLabel("Account manager")} >
      <div className="flex items-center justify-between gap-4 px-6 py-4">
        <div><Heading level="h2">{coreLabel("Account manager")}</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          {coreLabel("The account manager follows this company and its future orders.")}
        </Text></div>
        {editable && !portfolio.context.restricted && <ActionMenu groups={[{ actions: [{ label: coreLabel("Edit"), icon: <PencilSquare />, disabled: loading || busy, onClick: () => { setSelected(rows.find(row => (row.origins || [{ type: "direct" }]).some((origin: Row) => origin.type === "direct"))?.user_id || ""); setEditing(true); } }] }]} />}
      </div>
      {error && (
        <div role="alert" className="px-6 py-3">
          <Text size="small" className="text-ui-fg-error">
            {error}
          </Text>
          <Button size="small" variant="transparent" onClick={() => setVersion((n) => n + 1)}>{coreLabel("Retry")}</Button>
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

              </div>
            );
          })}
        </div>
      )}
      {editable && !portfolio.context.restricted && <Drawer open={editing} onOpenChange={open => { if (!busy) setEditing(open); }}><Drawer.Content>
        <form className="flex min-h-0 flex-1 flex-col" onSubmit={event => {
          event.preventDefault();
          const direct = rows.find(row => (row.origins || [{ type: "direct" }]).some((origin: Row) => origin.type === "direct"));
          if (busy || (!selected && !direct?.user_id)) return;
          void mutate(selected ? undefined : direct?.user_id);
        }}>
          <Drawer.Header><Drawer.Title>{coreLabel("Account manager")}</Drawer.Title></Drawer.Header>
          <Drawer.Body className="flex min-h-0 flex-1 flex-col gap-y-4 overflow-y-auto">
            <Label htmlFor="account-manager-select">{coreLabel("Assign account manager")}</Label>
            <Select value={selected || "unassigned"} onValueChange={value => setSelected(value === "unassigned" ? "" : value)} disabled={busy}>
              <Select.Trigger id="account-manager-select"><Select.Value placeholder={coreLabel("Select account manager")} /></Select.Trigger>
              <Select.Content><Select.Item value="unassigned">{coreLabel("Unassigned")}</Select.Item>{selected && !portfolio.representatives.some(row => row.user_id === selected) && <Select.Item value={selected}>{representativeName(rows.find(row => row.user_id === selected)?.user || rows.find(row => row.user_id === selected) || {})}</Select.Item>}{portfolio.representatives.map(row => <Select.Item key={row.user_id} value={row.user_id}>{representativeName(row.user || row)}</Select.Item>)}</Select.Content>
            </Select>
            {error && <Text role="alert" size="small" className="text-ui-fg-error">{error}</Text>}
          </Drawer.Body>
          <Drawer.Footer><Button size="small" type="button" variant="secondary" disabled={busy} onClick={() => setEditing(false)}>{coreLabel("Cancel")}</Button><Button size="small" type="submit" disabled={busy || (!selected && !rows.some(row => row.user_id && (row.origins || [{ type: "direct" }]).some((origin: Row) => origin.type === "direct")))} isLoading={busy}>{coreLabel("Save")}</Button></Drawer.Footer>
        </form>
      </Drawer.Content></Drawer>}
    </Container>
  );
}
