import { useEffect, useMemo, useState } from "react";
import { Badge, Button, Input, Label, Table, Text } from "@medusajs/ui";
import { creditApi, errorMessage } from "../../lib/client";
import { companyChoice, createCompanySearchLoader, type CompanyChoice } from "./company-picker-query";

export default function CompanyPicker({ value, onChange, onReadyChange, disabled = false }: {
  value: string;
  onChange: (id: string) => void;
  onReadyChange: (ready: boolean) => void;
  disabled?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [rows, setRows] = useState<CompanyChoice[]>([]);
  const [count, setCount] = useState(0);
  const [selected, setSelected] = useState<CompanyChoice | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const loader = useMemo(() => createCompanySearchLoader(path => creditApi<unknown>(path)), []);
  useEffect(() => {
    let live = true;
    onReadyChange(false);
    if (!value) { setSelected(null); return; }
    if (selected?.id === value) { onReadyChange(true); return; }
    creditApi<{ company?: unknown }>(`/admin/b2b/companies/${encodeURIComponent(value)}`)
      .then(data => {
        if (!live) return;
        const company = companyChoice(data.company);
        if (company.id !== value) throw new Error("Company details do not match the selected Company");
        setSelected(company); setQuery(company.name.slice(0, 200)); onReadyChange(true);
      })
      .catch(error => { if (live) { setSelected(null); setError(errorMessage(error)); } });
    return () => { live = false; };
  }, [value]);
  useEffect(() => {
    if (disabled) return;
    setLoading(true); setError("");
    void loader.load(query, offset, page => { setRows(page.companies); setCount(page.count); setLoading(false); }, error => { setRows([]); setCount(0); setError(errorMessage(error)); setLoading(false); });
    return () => loader.cancel();
  }, [query, offset, disabled, loader]);
  return <div className="flex flex-col gap-y-2">
    <Label htmlFor="credit-company">Company</Label>
    <Input id="credit-company" placeholder="Search companies" maxLength={200} disabled={disabled} value={query} onChange={event => {
      setQuery(event.target.value); setOffset(0); setSelected(null); onChange(""); onReadyChange(false);
    }} />
    {selected && <Badge>{selected.name}</Badge>}
    {error && <Text role="alert" className="text-ui-fg-error">{error}</Text>}
    {loading ? <Text role="status">Loading companies…</Text> : <>
      <Table><Table.Body>{rows.map(company => <Table.Row key={company.id}>
        <Table.Cell>{company.name}<Text size="small" className="text-ui-fg-subtle">{company.id}</Text></Table.Cell>
        <Table.Cell><Button type="button" size="small" variant="secondary" disabled={disabled} onClick={() => {
          setSelected(company); setQuery(company.name.slice(0, 200)); onChange(company.id); onReadyChange(true);
        }}>{value === company.id ? "Selected" : "Select"}</Button></Table.Cell>
      </Table.Row>)}</Table.Body></Table>
      {!rows.length && !error && <Text>No matching companies.</Text>}
    </>}
    <div className="flex justify-end gap-x-2">
      <Button type="button" variant="secondary" size="small" disabled={disabled || loading || offset === 0} onClick={() => setOffset(value => Math.max(0, value - 5))}>Previous</Button>
      <Button type="button" variant="secondary" size="small" disabled={disabled || loading || offset + 5 >= count} onClick={() => setOffset(value => value + 5)}>Next</Button>
    </div>
  </div>;
}
