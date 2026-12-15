import { creditLabel, useCreditLocale } from "../../../i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { Label, Text } from "@medusajs/ui";
import { Combobox } from "@medusajs/dashboard/components";
import { creditApi, errorMessage } from "../../../lib/client";
import { companyChoice, createCompanySearchLoader, type CompanyChoice } from "./company-picker-query";

/** The same native searchable selector as other Admin resource fields. */
export default function CompanyPicker({ value, onChange, onReadyChange, disabled = false }: {
  value: string;
  onChange: (id: string) => void;
  onReadyChange: (ready: boolean) => void;
  disabled?: boolean;
}) {
  const [query, setQuery] = useState("");
  useCreditLocale();
  const [offset, setOffset] = useState(0);
  const [rows, setRows] = useState<CompanyChoice[]>([]);
  const [count, setCount] = useState(0);
  const [selected, setSelected] = useState<CompanyChoice | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const loader = useMemo(() => createCompanySearchLoader(path => creditApi<unknown>(path)), []);
  const ready = useRef(onReadyChange); ready.current = onReadyChange;
  useEffect(() => {
    let live = true;
    ready.current(false);
    if (!value) { setSelected(null); return; }
    if (selected?.id === value) { ready.current(true); return; }
    creditApi<{ company?: unknown }>(`/admin/b2b/companies/${encodeURIComponent(value)}`)
      .then(data => {
        if (!live) return;
        const company = companyChoice(data.company);
        if (company.id !== value) throw new Error("Company details do not match the selected Company");
        setSelected(company); ready.current(true);
      })
      .catch(error => { if (live) { setSelected(null); setError(errorMessage(error)); } });
    return () => { live = false; };
  }, [value]);
  useEffect(() => {
    if (disabled) return;
    setLoading(true); setError("");
    const timer = setTimeout(() => { void loader.load(query, offset, page => {
      setRows(previous => [...(offset ? previous : []), ...page.companies].filter((row, index, all) => all.findIndex(other => other.id === row.id) === index));
      setCount(page.count); setLoading(false);
    }, error => { setRows([]); setCount(0); setError(errorMessage(error)); setLoading(false); }); }, 250);
    return () => { clearTimeout(timer); loader.cancel(); };
  }, [query, offset, disabled, loader]);
  const choices = [...(selected ? [selected] : []), ...rows].filter((row, index, all) => all.findIndex(other => other.id === row.id) === index);
  return <div className="flex flex-col gap-y-2">
    <Label htmlFor="credit-company">{creditLabel("Company")}</Label>
    <Combobox id="credit-company" value={selected?.id === value ? value : ""} disabled={disabled}
      options={choices.map(company => ({ value: company.id, label: company.name }))}
      placeholder={value && !selected && !error ? creditLabel("Loading company…") : creditLabel("Select a company")}
      searchValue={query} onSearchValueChange={text => { setQuery(text.slice(0, 200)); setOffset(0); }}
      isFetchingNextPage={loading} fetchNextPage={() => { if (!loading && offset + 5 < count) setOffset(current => current + 5); }}
      onChange={next => {
        const company = choices.find(company => company.id === next);
        setSelected(company ?? null); onChange(company?.id ?? ""); ready.current(Boolean(company));
      }} />
    {error && <Text role="alert" size="small" className="text-ui-fg-error">{error}</Text>}
  </div>;
}
