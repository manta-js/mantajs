import { useCallback, useEffect, useRef, useState } from "react";
import { api, message } from "./client";
import { label } from "../i18n";

export type OwnerOption = { value: string; label: string };
type Owner = { id: string; name?: string; first_name?: string | null; last_name?: string | null };
type Scope = "company" | "personal";
export function useOwnerDirectory({ scope, value, enabled = true, onSelected }: {
  scope: Scope; value: unknown; enabled?: boolean; onSelected?: (option: OwnerOption) => void;
}) {
  const path = scope === "company" ? "/admin/b2b/companies" : "/admin/lists/personal-owners";
  const selected = typeof value === "string" ? value : "";
  const [search, setSearch] = useState("");
  const [data, setData] = useState<{ path: string; search: string; options: OwnerOption[] }>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const generation = useRef(0);
  const cursor = useRef({ offset: 0, count: 0 });
  const loadingRef = useRef(false);
  const chosen = useRef<{ path: string; option: OwnerOption } | undefined>(undefined);
  const query = useRef(search); query.current = search;
  const selectedCallback = useRef(onSelected); selectedCallback.current = onSelected;
  const option = (owner: Owner): OwnerOption => ({ value: owner.id, label: owner.name || [owner.first_name, owner.last_name].filter(Boolean).join(" ") || label(scope === "company" ? "Unnamed company" : "Unnamed customer") });
  async function fetchPage(offset: number, version: number) {
    loadingRef.current = true; setLoading(true); setError("");
    try {
      const response = await api<{ companies?: Owner[]; customers?: Owner[]; count: number }>(`${path}?limit=20&offset=${offset}&q=${encodeURIComponent(search)}`);
      if (version !== generation.current) return;
      const rows = response.companies ?? response.customers ?? [];
      cursor.current = { offset: offset + rows.length, count: response.count };
      const selectedOption = chosen.current?.path === path ? chosen.current.option : undefined;
      setData(previous => {
        const initial = offset && previous?.path === path && previous.search === search ? previous.options : selectedOption ? [selectedOption] : [];
        return { path, search, options: [...initial, ...rows.map(option)].filter((row, index, all) => all.findIndex(other => other.value === row.value) === index) };
      });
    } catch (error) { if (version === generation.current) setError(message(error)); }
    finally { if (version === generation.current) { loadingRef.current = false; setLoading(false); } }
  }
  useEffect(() => {
    const version = ++generation.current; cursor.current = { offset: 0, count: 0 };
    if (!enabled) { loadingRef.current = false; setLoading(false); return; }
    loadingRef.current = true; setLoading(true);
    const timer = setTimeout(() => { void fetchPage(0, version); }, 250);
    return () => { clearTimeout(timer); generation.current++; };
  }, [path, search, enabled, revision]);
  useEffect(() => {
    if (!enabled || !selected) { if (!selected) chosen.current = undefined; return; }
    let live = true;
    api<{ company?: Owner; customer?: Owner }>(`${path}/${encodeURIComponent(selected)}`).then(response => {
      const owner = response.company ?? response.customer;
      if (!live || !owner) return;
      const found = option(owner); chosen.current = { path, option: found };
      const currentSearch = query.current;
      setData(previous => ({ path, search: currentSearch, options: [found, ...(previous?.path === path && previous.search === currentSearch ? previous.options.filter(row => row.value !== found.value) : [])] }));
      selectedCallback.current?.(found);
    }).catch(error => { if (live) setError(message(error)); });
    return () => { live = false; };
  }, [path, selected, enabled]);
  const options = data?.path === path && data.search === search ? data.options : [];
  // The native Combobox observer retains its initial callback. Keep its action
  // stable while reading the latest search, generation and cursor.
  const nextPage = useRef<() => void>(() => undefined);
  nextPage.current = () => { if (enabled && !loadingRef.current && cursor.current.offset < cursor.current.count) void fetchPage(cursor.current.offset, generation.current); };
  const fetchNextPage = useCallback(() => nextPage.current(), []);
  return { options, search, setSearch, loading, error, fetchNextPage, refresh: () => setRevision(previous => previous + 1), remember: (value: string | null | undefined) => {
    const found = options.find(row => row.value === value);
    if (found) { chosen.current = { path, option: found }; selectedCallback.current?.(found); }
  } };
}
