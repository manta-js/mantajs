import { useCompanyLabels } from "../../../lib/company-labels";
import { Container, Heading, Text, Button, Input, Label, Table, Alert } from "@medusajs/ui";
import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { creditApi, errorMessage, money } from "../../../lib/client";

type Account = { id: string; company_id: string; currency_code: string; balance: number; reserved?: number };
type Movement = { id: string; type: string; amount: number; description?: string; reference_id?: string; reference_type?: string; created_by?: string; created_at: string };
type AccountDetailResponse = { company_credit_account?: Account; account?: Account };
type MovementList = { company_credit_transactions?: Movement[]; transactions?: Movement[]; count?: number };
const AccountDetail = () => {
  const { id } = useParams();
  const [account, setAccount] = useState<Account | null>(null);
  const companyLabels = useCompanyLabels(account ? [account.company_id] : []);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [count, setCount] = useState(0);
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [direction, setDirection] = useState("credit");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const requestKey = useRef("");
  useEffect(() => { setAccount(null); setEditing(false); setOffset(0); }, [id]);
  useEffect(() => {
    let live = true; setLoading(true); setError("");
    Promise.all([creditApi<AccountDetailResponse>(`/admin/company-credits/${id}`), creditApi<MovementList>(`/admin/company-credits/${id}/transactions?limit=20&offset=${offset}`)]).then(([detail, history]) => {
      if (live) { setAccount(detail.company_credit_account ?? detail.account ?? null); setMovements(history.company_credit_transactions ?? history.transactions ?? []); setCount(history.count ?? 0); }
    }).catch((e: unknown) => { if (live) setError(errorMessage(e)); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [id, offset, revision]);
  function openForm() { requestKey.current = crypto.randomUUID(); setAmount(""); setReason(""); setEditing(true); }
  async function record(event: React.FormEvent) {
    event.preventDefault(); if (!account) return; setBusy(true); setError("");
    try {
      await creditApi(`/admin/company-credits/${id}/transactions`, "POST", { type: direction, amount: Number(amount), description: reason.trim(), idempotency_key: requestKey.current, expected_balance: Number(account.balance) });
      setEditing(false); setRevision(v => v + 1);
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }
  return <div className="flex min-w-0 flex-col gap-y-4"><Container className="min-w-0"><Link to="/company-credits" className="text-ui-fg-interactive">Company credit</Link><Heading className="mt-3">Credit account</Heading>
    {error && <div className="my-3"><Alert variant="error">{error}</Alert><Button variant="secondary" onClick={() => setRevision(v => v + 1)}>Reload account</Button></div>}
    {loading && <Text>Loading account…</Text>}{account && <><div className="flex flex-col gap-y-3 py-4 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><Text className="text-ui-fg-subtle">Available credit · {account.currency_code.toUpperCase()}</Text><Heading>{money(account.balance, account.currency_code)}</Heading><Link to={`/b2b/companies/${account.company_id}`} className="text-ui-fg-interactive" title={account.company_id}>{companyLabels[account.company_id] || "Loading company…"}</Link>{account.reserved !== undefined && <Text>Reserved: {money(account.reserved, account.currency_code)}</Text>}</div><Button className="shrink-0 self-start sm:self-auto" onClick={openForm}>Record movement</Button></div><Text className="text-ui-fg-subtle">Company and currency identify this account. Credit settles the amount due and preserves the merchandise minimum.</Text></>}
    {editing && account && <form onSubmit={record} className="mt-4 flex flex-col gap-y-3 border-t pt-4"><Heading level="h2">Record movement</Heading><Label htmlFor="credit-direction">Movement</Label><select id="credit-direction" className="rounded border p-2" value={direction} onChange={e => setDirection(e.target.value)}><option value="credit">Credit</option><option value="debit">Debit</option></select><Label htmlFor="credit-amount">Amount ({account.currency_code.toUpperCase()})</Label><Input id="credit-amount" type="number" min="0.01" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} required /><Label htmlFor="credit-reason">Reason</Label><Input id="credit-reason" value={reason} onChange={e => setReason(e.target.value)} maxLength={500} required /><Text className="text-ui-fg-subtle">This records your administrator identity and the movement date. Reopen this form if the balance changed.</Text><div className="flex gap-x-2"><Button variant="secondary" type="button" onClick={() => setEditing(false)}>Cancel</Button><Button type="submit" isLoading={busy}>Confirm movement</Button></div></form>}
  </Container><Container className="min-w-0 p-0"><Heading level="h2" className="px-6 py-4">Movements</Heading><div className="max-w-full overflow-x-auto" role="region" aria-label="Company credit movements" tabIndex={0}><Table><Table.Header><Table.Row><Table.HeaderCell>Date</Table.HeaderCell><Table.HeaderCell>Movement</Table.HeaderCell><Table.HeaderCell>Amount</Table.HeaderCell><Table.HeaderCell>Reference / reason</Table.HeaderCell><Table.HeaderCell>Author</Table.HeaderCell></Table.Row></Table.Header><Table.Body>{movements.map(m => <Table.Row key={m.id}><Table.Cell>{new Date(m.created_at).toLocaleString()}</Table.Cell><Table.Cell>{m.type}</Table.Cell><Table.Cell>{account ? money(m.amount, account.currency_code) : m.amount}</Table.Cell><Table.Cell>{m.description || m.reference_id || "—"}</Table.Cell><Table.Cell>{m.created_by || "Unknown"}</Table.Cell></Table.Row>)}</Table.Body></Table></div>{!loading && !movements.length && <Text className="px-6 py-4">No movements recorded.</Text>}<div className="flex items-center justify-between px-6 py-4"><Text>{count} movements</Text><div className="flex gap-x-2"><Button variant="secondary" disabled={loading || offset === 0} onClick={() => setOffset(v => Math.max(0, v - 20))}>Previous</Button><Button variant="secondary" disabled={loading || offset + 20 >= count} onClick={() => setOffset(v => v + 20)}>Next</Button></div></div></Container></div>;
};
export default AccountDetail;
