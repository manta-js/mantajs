import { Combobox } from "@medusajs/dashboard/components";
import { useEffect, useRef, useState } from "react";
import { api, message } from "../lib/client";
import { label, useApprovalsLocale } from "../i18n";
import { buyerName } from "../lib/display";
import { ErrorState } from "./error-state";
export type Option = { value: string; label: string; symbol?: string };
type DirectoryRow = { id?: string; name?: string; code?: string; symbol?: string; buyer_id?: string; active?: boolean; role?: string; customer?: { first_name?: string; last_name?: string } };
export function DirectoryPicker({ kind, companyId, employeesOnly = false, value, onChange, selected, disabled = false, onSelected }: { kind: "company" | "buyer" | "currency"; companyId?: string; employeesOnly?: boolean; value: string; onChange: (value: string) => void; selected?: Option; disabled?: boolean; onSelected?: (option: Option) => void }) {
 useApprovalsLocale();
 const [search, setSearch] = useState(""); const [options, setOptions] = useState<Option[]>([]); const [loading, setLoading] = useState(false); const [error, setError] = useState(""); const [revision, setRevision] = useState(0);
 const generation = useRef(0); const cursor = useRef({ offset: 0, count: 0 }); const selectedRef = useRef(selected); selectedRef.current = selected;
 const path = kind === "company" ? "/admin/b2b/companies" : kind === "buyer" && companyId ? `/admin/b2b/companies/${encodeURIComponent(companyId)}/buyers` : kind === "currency" ? "/admin/currencies" : null;
 const title = kind === "company" ? "Company" : kind === "currency" ? "Currency" : employeesOnly ? "Employee" : "Buyer";
 async function fetchPage(offset: number, version: number) {
  if (!path) return;
  setLoading(true); setError("");
  try { const data = await api<{ companies?: DirectoryRow[]; buyers?: DirectoryRow[]; currencies?: DirectoryRow[]; count: number }>(`${path}?limit=20&offset=${offset}&q=${encodeURIComponent(search)}`);
   if (version !== generation.current) return;
   const rows = data.companies ?? data.buyers ?? data.currencies ?? [];
   cursor.current = { offset: offset + rows.length, count: data.count };
   const values = rows.filter(row => kind !== "buyer" || (row.active !== false && (!employeesOnly || row.role === "employee"))).map(row => kind === "company" ? { value: row.id!, label: row.name || label("Unnamed company") } : kind === "currency" ? { value: row.code!, label: `${row.code!.toUpperCase()} · ${row.name || row.code!.toUpperCase()}`, symbol: row.symbol } : { value: row.buyer_id || row.id!, label: buyerName({ id: row.buyer_id || row.id!, ...row.customer }) });
   setOptions(previous => [...(offset ? previous : selectedRef.current ? [selectedRef.current] : []), ...values].filter((row, i, all) => all.findIndex(option => option.value === row.value) === i));
  } catch (error) { if (version === generation.current) setError(message(error)); } finally { if (version === generation.current) setLoading(false); }
 }
 useEffect(() => { const version = ++generation.current; cursor.current = { offset: 0, count: 0 }; const timer = setTimeout(() => { void fetchPage(0, version); }, 250); return () => { clearTimeout(timer); generation.current++; }; }, [path, search, revision, employeesOnly]);
 const values = selected && !options.some(row => row.value === selected.value) ? [selected, ...options] : options;
 return <div><Combobox aria-label={label(title)} disabled={disabled || !path} value={value} onChange={next => { const option = values.find(row => row.value === next); if (option) onSelected?.(option); onChange(next || ""); }} options={values} searchValue={search} onSearchValueChange={setSearch} placeholder={label(kind === "company" ? "Search companies…" : kind === "currency" ? "Search currencies…" : employeesOnly ? "Search Employees…" : "Search Buyers…")} isFetchingNextPage={loading} fetchNextPage={() => { if (!loading && cursor.current.offset < cursor.current.count) void fetchPage(cursor.current.offset, generation.current); }} /><ErrorState error={error} retry={() => setRevision(previous => previous + 1)} /></div>;
}
