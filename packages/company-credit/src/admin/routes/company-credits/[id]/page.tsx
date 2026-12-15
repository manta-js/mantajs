import { useCompanyLabels } from "../../../lib/company-labels";
import { useUserLabels } from "../../../lib/user-labels";
import { creditLabel as label, creditLocale, creditPagination, useCreditLocale } from "../../../i18n";
import { Container, Heading, Text, Button, Input, Label, Alert, Drawer, Select, DataTable, createDataTableColumnHelper, useDataTable } from "@medusajs/ui";
import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { creditApi, errorMessage, money } from "../../../lib/client";

type Account = { id: string; company_id: string; currency_code: string; balance: number; reserved?: number };
type Movement = { id: string; type: string; amount: number; description?: string; reference_id?: string; reference_type?: string; created_by?: string; created_at: string };
type AccountDetailResponse = { company_credit_account?: Account; account?: Account };
type MovementList = { company_credit_transactions?: Movement[]; transactions?: Movement[]; count?: number };
const helper = createDataTableColumnHelper<Movement>();
const AccountDetail = () => {
  useCreditLocale();
  const { id } = useParams();
  const [account, setAccount] = useState<Account | null>(null);
  const companyLabels = useCompanyLabels(account ? [account.company_id] : []);
  const [movements, setMovements] = useState<Movement[]>([]);
  const userLabels = useUserLabels(movements.flatMap(movement => movement.created_by ? [movement.created_by] : []));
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
  const [fieldErrors, setFieldErrors] = useState<{ amount?: string; reason?: string }>({});
  const requestKey = useRef("");
  useEffect(() => { setAccount(null); setEditing(false); setOffset(0); }, [id]);
  useEffect(() => {
    let live = true; setLoading(true); setError("");
    Promise.all([creditApi<AccountDetailResponse>(`/admin/company-credits/${id}`), creditApi<MovementList>(`/admin/company-credits/${id}/transactions?limit=20&offset=${offset}`)]).then(([detail, history]) => {
      if (live) { setAccount(detail.company_credit_account ?? detail.account ?? null); setMovements(history.company_credit_transactions ?? history.transactions ?? []); setCount(history.count ?? 0); }
    }).catch((e: unknown) => { if (live) setError(errorMessage(e)); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [id, offset, revision]);
  function openForm() { requestKey.current = crypto.randomUUID(); setAmount(""); setReason(""); setError(""); setFieldErrors({}); setEditing(true); }
  async function record(event: React.FormEvent) {
    event.preventDefault(); if (!account || busy) return;
    const invalid = { ...(!Number.isFinite(Number(amount)) || Number(amount) <= 0 ? { amount: label("Enter a positive amount.") } : {}), ...(!reason.trim() ? { reason: label("Enter a reason.") } : {}) };
    setFieldErrors(invalid); if (Object.keys(invalid).length) return;
    setBusy(true); setError("");
    try {
      await creditApi(`/admin/company-credits/${id}/transactions`, "POST", { type: direction, amount: Number(amount), description: reason.trim(), idempotency_key: requestKey.current, expected_balance: Number(account.balance) });
      setEditing(false); setRevision(v => v + 1);
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }
  const movementLabels: Record<string, string> = { credit: label("Credit"), debit: label("Debit"), hold: label("Hold"), hold_release: label("Hold released") };
  const columns = [
    helper.accessor("created_at", { header: label("Date"), cell: ({ getValue }) => new Date(getValue()).toLocaleString(creditLocale()) }),
    helper.accessor("type", { header: label("Movement"), cell: ({ getValue }) => movementLabels[getValue()] || getValue() }),
    helper.accessor("amount", { header: label("Amount"), align: "right", cell: ({ getValue }) => account ? money(getValue(), account.currency_code) : "—" }),
    helper.display({ id: "reference", header: label("Reference / reason"), cell: ({ row }) => row.original.description || row.original.reference_id || "—" }),
    helper.display({ id: "author", header: label("Author"), cell: ({ row }) => row.original.created_by ? userLabels[row.original.created_by] || label("Unknown user") : label("System") }),
  ];
  const table = useDataTable({ columns, data: movements, rowCount: count, getRowId: row => row.id, isLoading: loading, autoResetPageIndex: false,
    pagination: { state: { pageIndex: offset / 20, pageSize: 20 }, onPaginationChange: state => setOffset(state.pageIndex * 20) },
  });
  return <div className="flex min-w-0 flex-col gap-y-4">
    <Container className="min-w-0 p-0">
      <div className="px-6 py-4"><Link to="/company-credits" className="text-ui-fg-interactive">{label("Company credit")}</Link><Heading className="mt-3">{label("Credit account")}</Heading></div>
      {error && !editing && <div className="px-6 pb-4"><Alert variant="error">{error}</Alert><Button variant="secondary" onClick={() => setRevision(v => v + 1)}>{label("Reload account")}</Button></div>}
      {loading && !account && <Text className="px-6 pb-4">{label("Loading account…")}</Text>}
      {account && <div className="border-t px-6 py-4"><div className="flex flex-col gap-y-3 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><Text className="text-ui-fg-subtle">{label("Available credit")} · {account.currency_code.toUpperCase()}</Text><Heading>{money(account.balance, account.currency_code)}</Heading><Link to={`/b2b/companies/${account.company_id}`} className="text-ui-fg-interactive" title={account.company_id}>{companyLabels[account.company_id] || label("Loading company…")}</Link>{account.reserved !== undefined && <Text>{label("Reserved")}: {money(account.reserved, account.currency_code)}</Text>}</div><Button size="small" variant="secondary" className="shrink-0 self-start sm:self-auto" onClick={openForm}>{label("Record movement")}</Button></div><Text className="mt-4 text-ui-fg-subtle">{label("Available credit can be used to pay company orders.")}</Text></div>}
    </Container>
    <Container className="min-w-0 p-0"><Heading level="h2" className="px-6 py-4">{label("Movements")}</Heading><DataTable instance={table}><DataTable.Table emptyState={{ empty: { heading: label("No movements recorded."), description: label("Movements will appear here when the account changes.") } }} /><DataTable.Pagination translations={creditPagination()} /></DataTable></Container>
    <Drawer open={editing} onOpenChange={value => { if (!busy) setEditing(value); }}><Drawer.Content><Drawer.Header><Drawer.Title>{label("Record movement")}</Drawer.Title><Drawer.Description>{label("Record a credit or debit with a reason.")}</Drawer.Description></Drawer.Header><form noValidate onSubmit={record} className="flex min-h-0 flex-1 flex-col"><Drawer.Body className="flex flex-col gap-y-5">
      {error && <Alert variant="error">{error}</Alert>}
      <div className="flex flex-col gap-y-2"><Label htmlFor="credit-direction">{label("Movement")}</Label><Select value={direction} onValueChange={setDirection} disabled={busy}><Select.Trigger id="credit-direction"><Select.Value /></Select.Trigger><Select.Content><Select.Item value="credit">{label("Credit")}</Select.Item><Select.Item value="debit">{label("Debit")}</Select.Item></Select.Content></Select></div>
      <div className="flex flex-col gap-y-2"><Label htmlFor="credit-amount">{label("Amount")} ({account?.currency_code.toUpperCase()})</Label><Input id="credit-amount" type="number" min="0.01" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} disabled={busy} aria-invalid={Boolean(fieldErrors.amount)} />{fieldErrors.amount && <Text role="alert" size="small" className="text-ui-fg-error">{fieldErrors.amount}</Text>}</div>
      <div className="flex flex-col gap-y-2"><Label htmlFor="credit-reason">{label("Reason")}</Label><Input id="credit-reason" value={reason} onChange={e => setReason(e.target.value)} maxLength={500} disabled={busy} aria-invalid={Boolean(fieldErrors.reason)} />{fieldErrors.reason && <Text role="alert" size="small" className="text-ui-fg-error">{fieldErrors.reason}</Text>}</div>
      <Text size="small" className="text-ui-fg-subtle">{label("This records your administrator identity and the movement date. Reopen this form if the balance changed.")}</Text>
    </Drawer.Body><Drawer.Footer><Button variant="secondary" type="button" disabled={busy} onClick={() => setEditing(false)}>{label("Cancel")}</Button><Button type="submit" disabled={busy} isLoading={busy}>{label("Confirm movement")}</Button></Drawer.Footer></form></Drawer.Content></Drawer>
  </div>;
};
export default AccountDetail;
