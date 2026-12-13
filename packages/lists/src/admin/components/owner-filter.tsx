import { Combobox } from "@medusajs/dashboard/components";
import { useEffect, useRef, useState } from "react";
import { api, message } from "../lib/client";
import { label, useListsLocale } from "../i18n";
import { ErrorState } from "./error-state";

export type OwnerOption = { value: string; label: string };
type Owner = { id: string; name?: string; first_name?: string; last_name?: string };
export function OwnerFilter({ scope, value, onChange, onSelected }: { scope: "company" | "personal"; value: unknown; onChange: (value: string | null) => void; onSelected: (option: OwnerOption) => void }) {
  useListsLocale();
  const [search, setSearch] = useState("");
  const [options, setOptions] = useState<OwnerOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const cursor = useRef({ offset: 0, count: 0 });
  const generation = useRef(0);
  const selectedOption = useRef<OwnerOption | undefined>(undefined);
  const selected = typeof value === "string" ? value : "";
  const path = scope === "company" ? "/admin/b2b/companies" : "/admin/customers";
  function option(owner: Owner): OwnerOption {
    return { value: owner.id, label: owner.name || [owner.first_name, owner.last_name].filter(Boolean).join(" ") || label(scope === "company" ? "Unnamed company" : "Unnamed customer") };
  }
  async function fetchPage(offset: number, version: number) {
    setLoading(true); setError("");
    try {
      const data = await api<{ companies?: Owner[]; customers?: Owner[]; count: number }>(`${path}?limit=20&offset=${offset}&q=${encodeURIComponent(search)}`);
      if (version !== generation.current) return;
      const rows = data.companies ?? data.customers ?? [];
      cursor.current = { offset: offset + rows.length, count: data.count };
      setOptions(previous => [...(offset ? previous : selectedOption.current ? [selectedOption.current] : []), ...rows.map(option)].filter((value, index, all) => all.findIndex(row => row.value === value.value) === index));
    } catch (error) { if (version === generation.current) setError(message(error)); }
    finally { if (version === generation.current) setLoading(false); }
  }
  useEffect(() => {
    const version = ++generation.current;
    cursor.current = { offset: 0, count: 0 };
    setLoading(true);
    const timer = setTimeout(() => { void fetchPage(0, version); }, 250);
    return () => { clearTimeout(timer); generation.current++; };
  }, [scope, search, revision]);
  const currentSelected = useRef(onSelected); currentSelected.current = onSelected;
  useEffect(() => {
    if (!selected) return;
    let live = true;
    api<{ company?: Owner; customer?: Owner }>(`${path}/${encodeURIComponent(selected)}`).then(data => {
      const owner = data.company ?? data.customer;
      if (!live || !owner) return;
      const found = option(owner);
      selectedOption.current = found;
      setOptions(previous => previous.some(row => row.value === found.value) ? previous : [found, ...previous]);
      currentSelected.current(found);
    }).catch(error => { if (live) setError(message(error)); });
    return () => { live = false; };
  }, [selected, path]);
  return <div className="w-80 p-3"><Combobox aria-label={label(scope === "company" ? "Company" : "Customer")} value={selected} options={options} placeholder={label(scope === "company" ? "Search companies…" : "Search customers…")} searchValue={search} onSearchValueChange={setSearch} isFetchingNextPage={loading} fetchNextPage={() => { if (!loading && cursor.current.offset < cursor.current.count) void fetchPage(cursor.current.offset, generation.current); }} onChange={next => {
    const chosen = options.find(option => option.value === next);
    if (chosen) currentSelected.current(chosen);
    onChange(next || null);
  }} /><ErrorState error={error} retry={() => setRevision(value => value + 1)} /></div>;
}
