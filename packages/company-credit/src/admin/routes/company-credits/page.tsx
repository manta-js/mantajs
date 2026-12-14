import CompanyPicker from "./company-picker";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Container, Heading, Text, Button, Input, Label, Table, Alert } from "@medusajs/ui";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { creditApi, errorMessage, money } from "../../lib/client";

type Account = { id: string; company_id: string; currency_code: string; balance: number };
type AccountList = { company_credit_accounts?: Account[]; accounts?: Account[]; count?: number };
const Accounts = () => {
  const [params] = useSearchParams();
  const companyFilter = params.get("company_id") || "";
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [count, setCount] = useState(0);
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [company, setCompany] = useState(companyFilter);
  const [companyReady, setCompanyReady] = useState(false);
  const [currency, setCurrency] = useState("");
  const [balance, setBalance] = useState("0");
  useEffect(() => { setOffset(0); setCompany(companyFilter); }, [companyFilter]);
  useEffect(() => {
    let live = true; setLoading(true); setError("");
    const query = new URLSearchParams({ limit: "20", offset: String(offset) });
    if (companyFilter) query.set("company_id", companyFilter);
    creditApi<AccountList>(`/admin/company-credits?${query}`).then(data => {
      if (live) { setAccounts(data.company_credit_accounts ?? data.accounts ?? []); setCount(data.count ?? 0); }
    }).catch((e: unknown) => { if (live) setError(errorMessage(e)); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [companyFilter, offset, revision]);
  async function create(event: React.FormEvent) {
    event.preventDefault(); if (!company || !companyReady) { setError("Select a Company from the search results."); return; } setBusy(true); setError("");
    try {
      await creditApi("/admin/company-credits", "POST", { company_id: company.trim(), currency_code: currency.toLowerCase(), opening_balance: Number(balance) });
      setShowForm(false); setBalance("0"); setRevision(v => v + 1);
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }
  return <Container className="min-w-0 p-0"><div className="flex items-center justify-between px-6 py-4"><div><Heading>Company credit</Heading><Text className="text-ui-fg-subtle">Company accounts and movements, grouped by currency.</Text></div><Button onClick={() => setShowForm(!showForm)}>Create account</Button></div>
    {error && <div className="px-6 pb-4"><Alert variant="error">{error}</Alert><Button variant="secondary" onClick={() => setRevision(v => v + 1)}>Retry</Button></div>}
    {showForm && <form onSubmit={create} className="flex flex-col gap-y-3 border-y p-6"><Heading level="h2">Create company credit account</Heading><CompanyPicker value={company} onChange={setCompany} onReadyChange={setCompanyReady} disabled={busy} /><Label htmlFor="credit-currency">Company currency</Label><Input id="credit-currency" value={currency} onChange={e => setCurrency(e.target.value)} minLength={3} maxLength={3} pattern="[A-Za-z]{3}" placeholder="eur" required /><Label htmlFor="credit-opening">Opening credit</Label><Input id="credit-opening" type="number" min="0" step="0.01" value={balance} onChange={e => setBalance(e.target.value)} required /><Text className="text-ui-fg-subtle">A positive opening credit creates a dated movement. The company and currency identify this account.</Text><div className="flex gap-x-2"><Button type="button" variant="secondary" onClick={() => setShowForm(false)}>Cancel</Button><Button type="submit" disabled={!company || !companyReady || busy} isLoading={busy}>Create account</Button></div></form>}
    <div className="max-w-full overflow-x-auto" role="region" aria-label="Company credit accounts" tabIndex={0}><Table><Table.Header><Table.Row><Table.HeaderCell>Company</Table.HeaderCell><Table.HeaderCell>Currency</Table.HeaderCell><Table.HeaderCell>Available</Table.HeaderCell><Table.HeaderCell>Account</Table.HeaderCell></Table.Row></Table.Header><Table.Body>{accounts.map(account => <Table.Row key={account.id}><Table.Cell><Link to={`/b2b/companies/${account.company_id}`}>{account.company_id}</Link></Table.Cell><Table.Cell>{account.currency_code.toUpperCase()}</Table.Cell><Table.Cell>{money(account.balance, account.currency_code)}</Table.Cell><Table.Cell><Link className="text-ui-fg-interactive" to={`/company-credits/${account.id}`}>View account</Link></Table.Cell></Table.Row>)}</Table.Body></Table></div>
    {loading ? <Text className="p-6">Loading accounts…</Text> : accounts.length === 0 && <Text className="p-6">No credit accounts found.</Text>}
    <div className="flex items-center justify-between px-6 py-4"><Text>{count} accounts</Text><div className="flex gap-x-2"><Button variant="secondary" disabled={loading || offset === 0} onClick={() => setOffset(v => Math.max(0, v - 20))}>Previous</Button><Button variant="secondary" disabled={loading || offset + 20 >= count} onClick={() => setOffset(v => v + 20)}>Next</Button></div></div></Container>;
};
export const config = defineRouteConfig({ label: "Company credit" });
export default Accounts;
