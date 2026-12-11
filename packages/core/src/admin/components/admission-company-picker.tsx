import { coreLabel } from "../i18n/core-labels";
import { useEffect, useState } from "react";
import { Text } from "@medusajs/ui";
import { Combobox } from "./native-combobox";
import { useResource } from "../lib/api";
/** Uses the native server-search combobox; selection retains its label across pages. */
export function AdmissionCompanyPicker({ id, value, onChange, disabled = false }: { id: string; value: string; onChange: (value: string) => void; disabled?: boolean }) {
  const [search, setSearch] = useState(""), [offset, setOffset] = useState(0);
  const [options, setOptions] = useState<{ value: string; label: string }[]>([]);
  const [selected, setSelected] = useState<{ value: string; label: string }[]>([]);
  const current = useResource(value ? `/admin/b2b/companies/${encodeURIComponent(value)}` : null);
  useEffect(() => {
    if (current.data?.company) setSelected([{ value: current.data.company.id, label: current.data.company.name }]);
  }, [current.data]);
  const { data, error, loading } = useResource(`/admin/b2b/companies?limit=20&offset=${offset}&q=${encodeURIComponent(search)}`);
  useEffect(() => {
    if (!data) return;
    const next = data.companies.map((row: any) => ({ value: row.id, label: `${row.name} · ${row.currency_code?.toUpperCase() || ""}` }));
    setOptions(previous => offset ? [...new Map([...previous, ...next].map(row => [row.value, row])).values()] : next);
  }, [data, offset]);
  return <>
    <Combobox id={id} disabled={disabled} value={value} onChange={(next?: string) => { const option = options.find(row => row.value === next); if (option) setSelected([option]); onChange(next || ""); }} options={options} selectedOptions={selected} searchValue={search} onSearchValueChange={text => { setSearch(text); setOffset(0); setOptions([]); }} fetchNextPage={data && offset + 20 < data.count ? () => setOffset(previous => previous + 20) : undefined} isFetchingNextPage={loading} allowClear placeholder={coreLabel("Search companies")} />
    {error && <Text role="alert">{error}</Text>}
  </>;
}
