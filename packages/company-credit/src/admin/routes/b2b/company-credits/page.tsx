import { creditLabel, useCreditLocale, creditPagination } from "../../../i18n";
import { creditFilterState, changeCreditQuery, creditAccountQuery } from "./table-query";
import CompanyPicker from "./company-picker";
import { CurrencyDollar } from "@medusajs/icons";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { NativeTableFilterMenu } from "@mantajs/core/admin-filter-menu";
import { Container, Heading, Text, Button, Input, Label, Alert, Drawer, DataTable, createDataTableColumnHelper, useDataTable, type DataTableFilteringState } from "@medusajs/ui";
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { creditApi, errorMessage, money } from "../../../lib/client";
import { useCompanyLabels } from "../../../lib/company-labels";

type Account = { id: string; company_id: string; currency_code: string; balance: number; reserved?: number };
type AccountList = { company_credit_accounts?: Account[]; accounts?: Account[]; count?: number };
const helper = createDataTableColumnHelper<Account>();
const Accounts = () => {
  useCreditLocale();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const companyFilter = params.get("company_id") || "";
  const currencyFilter = params.get("currency_code") || "";
  const rawOffset = Number(params.get("offset") || 0);
  const offset = Number.isSafeInteger(rawOffset) && rawOffset >= 0 ? Math.floor(rawOffset / 20) * 20 : 0;
  const [accounts, setAccounts] = useState<Account[]>([]);
  const companyLabels = useCompanyLabels([...accounts.map(account => account.company_id), ...(companyFilter ? [companyFilter] : [])]);
  const [count, setCount] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [company, setCompany] = useState(companyFilter);
  const [companyReady, setCompanyReady] = useState(false);
  const [currency, setCurrency] = useState("");
  const [balance, setBalance] = useState("0");
  const change = (values: Record<string, string | undefined>, reset = true) => setParams(previous => changeCreditQuery(previous, values, reset));
  useEffect(() => {
    let live = true; setLoading(true); setError("");
    const query = creditAccountQuery(params);
    creditApi<AccountList>(`/admin/company-credits?${query}`).then(data => {
      if (live) { setAccounts(data.company_credit_accounts ?? data.accounts ?? []); setCount(data.count ?? 0); }
    }).catch((e: unknown) => { if (live) { setAccounts([]); setCount(0); setError(errorMessage(e)); } }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [companyFilter, currencyFilter, offset, revision]);
  async function create(event: React.FormEvent) {
    event.preventDefault(); if (!company || !companyReady) { setError(creditLabel("Select a Company from the search results.")); return; } setBusy(true); setError("");
    try {
      const created = await creditApi<{ company_credit_account?: Account }>("/admin/company-credits", "POST", { company_id: company.trim(), currency_code: currency.toLowerCase(), opening_balance: Number(balance) });
      setShowForm(false); setBalance("0"); setRevision(v => v + 1);
      if (created.company_credit_account?.id) navigate(`/b2b/company-credits/${created.company_credit_account.id}`);
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }
  const columns = [
    helper.accessor("company_id", { header: creditLabel("Company"), cell: ({ row }) => <Link className="font-medium text-ui-fg-interactive" title={row.original.company_id} to={`/b2b/companies/${row.original.company_id}`}>{companyLabels[row.original.company_id] || creditLabel("Loading company…")}</Link> }),
    helper.accessor("currency_code", { header: creditLabel("Currency"), cell: ({ getValue }) => getValue().toUpperCase() }),
    helper.accessor("balance", { header: creditLabel("Available"), align: "right", cell: ({ row }) => money(row.original.balance, row.original.currency_code) }),
    helper.display({ id: "reserved", header: creditLabel("Reserved"), cell: ({ row }) => row.original.reserved === undefined ? "—" : money(row.original.reserved, row.original.currency_code) }),
    helper.display({ id: "account", header: "", cell: ({ row }) => <Link className="text-ui-fg-interactive" to={`/b2b/company-credits/${row.original.id}`}>{creditLabel("View account")}</Link> }),
  ];
  const filtering: DataTableFilteringState = creditFilterState(params);
  // UI4 resolves a custom filter's chip label through the same options metadata
  // as its built-in resource filters. Keep the ID in URL/API state only.
  const companyFilterDefinition = {
    id: "company_id", type: "custom" as const, label: creditLabel("Company"),
    options: companyFilter ? [{ value: companyFilter, label: companyLabels[companyFilter] || creditLabel("Loading company…") }] : [],
    render: ({ value, onChange }: { value: unknown; onChange: (value: string) => void }) => <div className="w-72 p-3"><CompanyPicker value={typeof value === "string" ? value : ""} onChange={onChange} onReadyChange={() => {}} /></div>,
  };
  const table = useDataTable({ columns, data: accounts, rowCount: count, getRowId: row => row.id, isLoading: loading, autoResetPageIndex: false,
    onRowClick: (event, row) => { if (!event.defaultPrevented && !(event.target as HTMLElement).closest("a,button,input,select,textarea")) navigate(`/b2b/company-credits/${row.id}`); },
    pagination: { state: { pageIndex: offset / 20, pageSize: 20 }, onPaginationChange: state => change({ offset: String(state.pageIndex * 20) }, false) },
    filtering: { state: filtering, onFilteringChange: values => change({ company_id: "company_id" in values ? typeof values.company_id === "string" ? values.company_id : "" : undefined, currency_code: "currency_code" in values ? typeof values.currency_code === "string" ? values.currency_code.toLowerCase() : "" : undefined }) },
    filters: [
      companyFilterDefinition,
      { id: "currency_code", type: "string", label: creditLabel("Currency") },
    ],
  });
  return <Container className="min-w-0 p-0">
    <div className="flex items-center justify-between gap-4 px-6 py-4"><div><Heading>{creditLabel("Company credit")}</Heading><Text size="small" className="text-ui-fg-subtle">{creditLabel("Company balances and movements by currency.")}</Text></div><Button size="small" variant="secondary" onClick={() => { setCompany(companyFilter); setCompanyReady(false); setCurrency(""); setBalance("0"); setError(""); setShowForm(true); }}>{creditLabel("Create account")}</Button></div>
    {error && !showForm && <div className="px-6 pb-4"><Alert variant="error">{error}</Alert><Button size="small" variant="secondary" onClick={() => setRevision(v => v + 1)}>{creditLabel("Retry")}</Button></div>}
    <DataTable instance={table}><DataTable.Toolbar translations={{ clearAll: creditLabel("Clear all") }} className="flex items-center justify-between px-6 py-3"><NativeTableFilterMenu instance={table} label={creditLabel("Add filter")} /></DataTable.Toolbar><DataTable.Table emptyState={{ empty: { heading: creditLabel("No credit accounts"), description: creditLabel("Create a company credit account to get started.") }, filtered: { heading: creditLabel("No matching credit accounts"), description: creditLabel("Change your filters.") } }} /><DataTable.Pagination translations={creditPagination()} /></DataTable>
    <Drawer open={showForm} onOpenChange={value => { if (!busy) setShowForm(value); }}><Drawer.Content><Drawer.Header><Drawer.Title>{creditLabel("Create company credit account")}</Drawer.Title><Drawer.Description>{creditLabel("Choose the company and currency for this credit account.")}</Drawer.Description></Drawer.Header><form onSubmit={create} className="flex min-h-0 flex-1 flex-col"><Drawer.Body className="flex flex-col gap-y-5">
      {error && <Alert variant="error">{error}</Alert>}
      <CompanyPicker value={company} onChange={setCompany} onReadyChange={setCompanyReady} disabled={busy} />
      <div className="flex flex-col gap-y-2"><Label htmlFor="credit-currency">{creditLabel("Currency")}</Label><Input id="credit-currency" value={currency} onChange={e => setCurrency(e.target.value)} minLength={3} maxLength={3} pattern="[A-Za-z]{3}" placeholder="eur" required /></div>
      <div className="flex flex-col gap-y-2"><Label htmlFor="credit-opening">{creditLabel("Opening credit")}</Label><Input id="credit-opening" type="number" min="0" step="0.01" value={balance} onChange={e => setBalance(e.target.value)} required /></div>
      <Text size="small" className="text-ui-fg-subtle">{creditLabel("A positive opening credit creates a dated movement. Company and currency cannot be changed afterwards.")}</Text>
    </Drawer.Body><Drawer.Footer><Button type="button" variant="secondary" disabled={busy} onClick={() => setShowForm(false)}>{creditLabel("Cancel")}</Button><Button type="submit" disabled={!company || !companyReady || busy} isLoading={busy}>{creditLabel("Create account")}</Button></Drawer.Footer></form></Drawer.Content></Drawer>
  </Container>;
};
export const config = defineRouteConfig({ label: "Company credit", translationNs: "manta-company-credit", icon: CurrencyDollar });
export default Accounts;
