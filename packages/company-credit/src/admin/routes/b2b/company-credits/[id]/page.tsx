import { createMovementSession } from "../../../../lib/movement-session";
import { useCompanyLabels } from "../../../../lib/company-labels";
import { useUserLabels } from "../../../../lib/user-labels";
import { creditLabel as label, creditLocale, creditPagination, useCreditLocale } from "../../../../i18n";
import { Container, Heading, Text, Button, Input, Label, Alert, Drawer, Select, DataTable, createDataTableColumnHelper, useDataTable } from "@medusajs/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, type LoaderFunctionArgs, type UIMatch } from "react-router-dom";
import { creditApi, creditStatus, errorMessage, money } from "../../../../lib/client";

import { ActionMenu, LayoutComposer, SectionRow } from "@medusajs/dashboard/components";
import { CurrencyDollar } from "@medusajs/icons";

type Account = { id: string; company_id: string; currency_code: string; balance: number; reserved?: number };
type Movement = { id: string; type: string; amount: number; description?: string; reference_id?: string; reference_type?: string; created_by?: string; created_at: string };
type AccountDetailResponse = { company_credit_account?: Account; account?: Account };
type MovementList = { company_credit_transactions?: Movement[]; transactions?: Movement[]; count?: number };
type Snapshot = { account: Account; movements: Movement[]; count: number };
async function readSnapshot(id: string, offset = 0): Promise<Snapshot> {
  const [detail, history] = await Promise.all([creditApi<AccountDetailResponse>(`/admin/company-credits/${id}`), creditApi<MovementList>(`/admin/company-credits/${id}/transactions?limit=20&offset=${offset}`)]);
  const account = detail.company_credit_account ?? detail.account;
  if (!account || account.id !== id) throw new Error("Credit account response does not match the current account");
  return { account, movements: history.company_credit_transactions ?? history.transactions ?? [], count: history.count ?? 0 };
}
export const loader = async ({ params }: LoaderFunctionArgs) => {
  const detail = await creditApi<AccountDetailResponse>(`/admin/company-credits/${encodeURIComponent(params.id!)}`);
  const account = detail.company_credit_account ?? detail.account;
  if (!account || account.id !== params.id) throw new Error("Credit account response does not match the current account");
  let companyName: string | undefined;
  try {
    const company = await creditApi<{ company?: { name?: string } }>(`/admin/b2b/companies/${encodeURIComponent(account.company_id)}`);
    companyName = company.company?.name?.trim() || undefined;
  } catch { /* Company visibility follows the caller's existing permissions. */ }
  return { account, companyName };
};
export const handle = {
  breadcrumb: (match: UIMatch<{ account: Account; companyName?: string }>) => {
    const currency = match.loaderData?.account?.currency_code;
    const company = match.loaderData?.companyName || label("Credit account");
    return currency ? `${company} · ${currency.toUpperCase()}` : company;
  },
};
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
  const session = useMemo(() => createMovementSession<Snapshot>({ accountId: id ?? "", load: () => readSnapshot(id!), write: body => creditApi(`/admin/company-credits/${id}/transactions`, "POST", body), key: () => crypto.randomUUID() }), [id]);
  const currentSession = useRef(session); currentSession.current = session;
  const readGeneration = useRef(0);
  const isCurrent = () => currentSession.current === session && session.phase !== "inactive";
  const needsReload = session.phase === "conflict" || session.phase === "reloading";
  const uncertain = session.phase === "uncertain";
  const conflictMessage = () => label("The account changed. Reload the account, review the updated balance, then confirm this movement again.");
  const uncertainMessage = () => label("The result could not be confirmed. Retry this same movement to check its outcome before starting another.");
  useEffect(() => { session.activate(); return () => session.dispose(); }, [session]);
  useEffect(() => { setAccount(null); setMovements([]); setCount(0); setEditing(false); setOffset(0); setBusy(false); setAmount(""); setReason(""); }, [id]);
  useEffect(() => {
    let live = true; const generation = ++readGeneration.current; setLoading(true); setError("");
    readSnapshot(id!, offset).then(snapshot => {
      if (live && generation === readGeneration.current && currentSession.current === session) { session.seed(snapshot); setAccount(snapshot.account); setMovements(snapshot.movements); setCount(snapshot.count); }
    }).catch((e: unknown) => { if (live && generation === readGeneration.current) setError(errorMessage(e)); }).finally(() => { if (live && generation === readGeneration.current) setLoading(false); });
    return () => { live = false; };
  }, [id, offset, revision, session]);
  function openForm() {
    const pending = session.begin();
    if (!pending) { setAmount(""); setReason(""); }
    setError(session.phase === "conflict" ? conflictMessage() : session.phase === "uncertain" ? uncertainMessage() : ""); setFieldErrors({}); setEditing(true);
  }
  async function reloadInDrawer() {
    if (busy) return;
    readGeneration.current++; setBusy(true); setError("");
    try {
      const snapshot = await session.reload();
      if (snapshot && isCurrent()) { setAccount(snapshot.account); setMovements(snapshot.movements); setCount(snapshot.count); setOffset(0); setLoading(false); }
    } catch (e) { if (isCurrent()) setError(label("The account could not be reloaded. Your values are kept. Retry reloading before confirming.")); }
    finally { if (isCurrent()) setBusy(session.busy); }
  }
  async function record(event: React.FormEvent) {
    event.preventDefault(); if (!account || account.id !== id || busy || needsReload) return;
    const invalid = { ...(!Number.isFinite(Number(amount)) || Number(amount) <= 0 ? { amount: label("Enter a positive amount.") } : {}), ...(!reason.trim() ? { reason: label("Enter a reason.") } : {}) };
    setFieldErrors(invalid); if (Object.keys(invalid).length) return;
    setBusy(true); setError("");
    try {
      const result = await session.submit({ type: direction, amount: Number(amount), description: reason.trim() });
      if (result === "submitted" && isCurrent()) { setEditing(false); setLoading(true); setRevision(value => value + 1); }
    } catch (e) { if (isCurrent()) setError(creditStatus(e) === 409 ? conflictMessage() : session.phase === "uncertain" ? uncertainMessage() : errorMessage(e)); }
    finally { if (isCurrent()) setBusy(session.busy); }
  }
  const movementLabels: Record<string, string> = { credit: label("Credit"), debit: label("Debit"), hold: label("Hold"), hold_release: label("Hold released") };
  const columns = [
    helper.accessor("created_at", { header: label("Date"), cell: ({ getValue }) => new Date(getValue()).toLocaleString(creditLocale()) }),
    helper.accessor("type", { header: label("Movement"), cell: ({ getValue }) => movementLabels[getValue()] || getValue() }),
    helper.accessor("amount", { header: label("Amount"), align: "right", cell: ({ getValue }) => account ? money(getValue(), account.currency_code) : "—" }),
    helper.display({ id: "reference", header: label("Reference / reason"), cell: ({ row }) => row.original.description || row.original.reference_id || "—" }),
    helper.display({ id: "author", header: label("Author"), cell: ({ row }) => row.original.created_by ? userLabels[row.original.created_by] || label("Unknown user") : label("System") }),
  ];
  const table = useDataTable({ columns, data: account && account.id === id ? movements : [], rowCount: count, getRowId: row => row.id, isLoading: loading, autoResetPageIndex: false,
    pagination: { state: { pageIndex: offset / 20, pageSize: 20 }, onPaginationChange: state => setOffset(state.pageIndex * 20) },
  });
  return <>
    <LayoutComposer widgetsZonePrefix="company_credits.details" preferredLayoutId="core:two-column" data={account} sections={{
      main: <>
        <LayoutComposer.Entry id="CompanyCreditGeneralSection">
          <Container className="min-w-0 divide-y p-0">
            <div className="flex items-center justify-between px-6 py-4">
              <Heading>{account ? `${companyLabels[account.company_id] || label("Credit account")} · ${account.currency_code.toUpperCase()}` : label("Credit account")}</Heading>
              <ActionMenu groups={[{ actions: [{ label: label("Record movement"), icon: <CurrencyDollar />, disabled: !account || account.id !== id || loading || busy, onClick: openForm }] }]} />
            </div>
            {error && !editing && <div className="px-6 pb-4"><Alert role="alert" variant="error">{error}</Alert><Button variant="secondary" onClick={() => setRevision(v => v + 1)}>{label("Reload account")}</Button></div>}
            {loading && !account && <Text className="px-6 pb-4">{label("Loading account…")}</Text>}
            {account && account.id === id && <>
              <SectionRow title={label("Available credit")} value={money(account.balance, account.currency_code)} />
              {account.reserved !== undefined && <SectionRow title={label("Reserved")} value={money(account.reserved, account.currency_code)} />}
              <SectionRow title={label("Currency")} value={account.currency_code.toUpperCase()} />
              <div className="border-t px-6 py-4"><Text size="small" className="text-ui-fg-subtle">{label("Available credit can be used to pay company orders.")}</Text></div>
            </>}
          </Container>
        </LayoutComposer.Entry>
        <LayoutComposer.Entry id="CompanyCreditMovementsSection">
          <Container className="min-w-0 p-0"><div className="px-6 py-4"><Heading level="h2">{label("Movements")}</Heading></div><DataTable instance={table}><DataTable.Table emptyState={{ empty: { heading: label("No movements recorded."), description: label("Movements will appear here when the account changes.") } }} /><DataTable.Pagination translations={creditPagination()} /></DataTable></Container>
        </LayoutComposer.Entry>
      </>,
      side: <LayoutComposer.Entry id="CompanyCreditCompanySection">
        <Container className="min-w-0 divide-y p-0"><div className="px-6 py-4"><Heading level="h2">{label("Company")}</Heading></div>
          {account && account.id === id && <SectionRow title={label("Company")} value={<Link to={`/b2b/companies/${account.company_id}`} className="text-ui-fg-base hover:underline" title={companyLabels[account.company_id]}>{companyLabels[account.company_id] || label("Loading company…")}</Link>} />}
        </Container>
      </LayoutComposer.Entry>,
    }} />
    <Drawer open={editing} onOpenChange={value => { if (!busy) setEditing(value); }}><Drawer.Content className="overflow-hidden"><Drawer.Header className="shrink-0"><Drawer.Title>{label("Record movement")}</Drawer.Title><Drawer.Description>{label("Record a credit or debit with a reason.")}</Drawer.Description></Drawer.Header><form noValidate onSubmit={record} className="flex min-h-0 flex-1 flex-col"><Drawer.Body className="flex min-h-0 flex-1 flex-col gap-y-6 overflow-y-auto">
      {error && <Alert role="alert" variant="error">{error}</Alert>}
      {needsReload && <Button type="button" size="small" variant="secondary" disabled={busy} isLoading={session.phase === "reloading"} onClick={() => void reloadInDrawer()}>{label("Reload account")}</Button>}
      <Text size="small">{label("Available credit")}: {account ? money(account.balance, account.currency_code) : "—"}</Text>
      <div className="flex flex-col gap-y-2"><Label htmlFor="credit-direction">{label("Movement")}</Label><Select value={direction} onValueChange={setDirection} disabled={busy || uncertain}><Select.Trigger id="credit-direction"><Select.Value /></Select.Trigger><Select.Content><Select.Item value="credit">{label("Credit")}</Select.Item><Select.Item value="debit">{label("Debit")}</Select.Item></Select.Content></Select></div>
      <div className="flex flex-col gap-y-2"><Label htmlFor="credit-amount">{label("Amount")} ({account?.currency_code.toUpperCase()})</Label><Input id="credit-amount" type="number" min="0.01" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} disabled={busy || uncertain} aria-invalid={Boolean(fieldErrors.amount)} />{fieldErrors.amount && <Text role="alert" size="small" className="text-ui-fg-error">{fieldErrors.amount}</Text>}</div>
      <div className="flex flex-col gap-y-2"><Label htmlFor="credit-reason">{label("Reason")}</Label><Input id="credit-reason" value={reason} onChange={e => setReason(e.target.value)} maxLength={500} disabled={busy || uncertain} aria-invalid={Boolean(fieldErrors.reason)} />{fieldErrors.reason && <Text role="alert" size="small" className="text-ui-fg-error">{fieldErrors.reason}</Text>}</div>
      <Text size="small" className="text-ui-fg-subtle">{label("Your identity and the date are recorded. If the account changes, reload it here before confirming again.")}</Text>
    </Drawer.Body><Drawer.Footer className="shrink-0"><Button size="small" variant="secondary" type="button" disabled={busy} onClick={() => setEditing(false)}>{label("Cancel")}</Button><Button size="small" type="submit" disabled={busy || needsReload} isLoading={session.phase === "submitting"}>{label(uncertain ? "Retry movement" : "Confirm movement")}</Button></Drawer.Footer></form></Drawer.Content></Drawer>
  </>;
};
export default AccountDetail;
