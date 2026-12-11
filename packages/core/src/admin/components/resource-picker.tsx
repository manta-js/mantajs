import { coreLabel } from "../i18n/core-labels";
import { useEffect, useId, useMemo, useState } from "react";
import { Label, Text } from "@medusajs/ui";
import { Combobox } from "./native-combobox";
import { ErrorState } from "./table";
import { query, Row, useResource } from "../lib/api";

/** Native Medusa combobox with server search and internal infinite pagination. */
export function ResourcePicker({
  path, collection, label, selected, onChange, multiple = false,
  disabled = false, enableSearch = true,
  display = (row: Row) => row.name || row.title || row.email || row.id,
}: {
  path: string; collection: string; label: string; selected: Row[];
  onChange: (rows: Row[]) => void; multiple?: boolean; disabled?: boolean;
  enableSearch?: boolean; display?: (row: Row) => string;
}) {
  const id = useId();
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [page, setPage] = useState(0);
  const lookup = `${path}:${collection}:${term}`;
  const [loaded, setLoaded] = useState<{ lookup: string; rows: Row[] }>({ lookup: "", rows: [] });
  useEffect(() => {
    const timer = setTimeout(() => { setTerm(search); setPage(0); }, 300);
    return () => clearTimeout(timer);
  }, [search]);
  const resource = useResource(
    `${path}${path.includes("?") ? "&" : "?"}${query({ limit: 10, offset: page * 10, q: term })}`,
  );
  useEffect(() => {
    if (!resource.data) return;
    const rows = resource.data[collection] as Row[] || [];
    setLoaded((previous) => ({
      lookup,
      rows: [...new Map([
        ...(page && previous.lookup === lookup ? previous.rows : []), ...rows,
      ].map((row) => [row.id, row])).values()],
    }));
  }, [resource.data, collection, lookup, page]);
  const rows = useMemo(() => new Map([
    ...(loaded.lookup === lookup ? loaded.rows : []), ...selected,
  ].map((row) => [row.id, row])), [loaded, lookup, selected]);
  const count = Number(resource.data?.count || 0);
  const searching = search !== term;
  return (
    <div className="flex min-w-0 flex-col gap-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Combobox
        id={id}
        aria-label={label}
        disabled={disabled}
        value={multiple ? selected.map((row) => row.id) : selected[0]?.id || ""}
        options={(!searching && loaded.lookup === lookup ? loaded.rows : []).map((row) => ({ value: row.id, label: display(row) }))}
        selectedOptions={selected.map((row) => ({ value: row.id, label: display(row) }))}
        searchValue={search}
        onSearchValueChange={enableSearch ? setSearch : undefined}
        forceHideInput={!enableSearch}
        onChange={(value) => {
          const ids = Array.isArray(value) ? value : value ? [value] : [];
          onChange(ids.flatMap((id) => rows.has(id) ? [rows.get(id)!] : []));
        }}
        placeholder={coreLabel("Select {{name}}", { name: label.toLowerCase() })}
        displayMode="chips"
        allowClear
        fetchNextPage={
          !searching && !resource.loading && !resource.error && (page + 1) * 10 < count
            ? () => setPage((value) => value + 1) : undefined
        }
        isFetchingNextPage={searching || resource.loading}
        noResultsPlaceholder={searching || resource.loading ? coreLabel("Loading…") : coreLabel("No {{name}} found.", { name: label.toLowerCase() })}
      />
      {resource.error && <ErrorState message={resource.error} retry={resource.refresh} />}
      {resource.loading && <Text size="small" role="status">{coreLabel("Loading {{name}}…", { name: label.toLowerCase() })}</Text>}
    </div>
  );
}
