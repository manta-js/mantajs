import { defineRouteConfig } from "@medusajs/admin-sdk";
import {
  Badge,
  Button,
  Container,
  Heading,
  Input,
  Label,
  Text,
} from "@medusajs/ui";
import { useEffect, useRef, useState } from "react";
import { api, download, money, type Row } from "../../lib/api";
const BankTransfers = () => {
  const [rows, setRows] = useState<Row[]>([]),
    [selectedId, setSelectedId] = useState("");
  const [detail, setDetail] = useState<Row | null>(null),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false);
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [reason, setReason] = useState("");
  const [amount, setAmount] = useState(""),
    [reference, setReference] = useState("");
  const generation = useRef(0),
    receiptKey = useRef({ signature: "", key: "" });
  const base = (id = selectedId) =>
    `/admin/bank-transfers/orders/${encodeURIComponent(id)}`;
  const choose = async (id: string) => {
    const version = ++generation.current;
    setSelectedId(id);
    setDetail(null);
    setLoading(true);
    setError("");
    setNotice("");
    setReason("");
    setAmount("");
    setReference("");
    try {
      const result = await api(base(id));
      if (version === generation.current) {
        setDetail(result);
        const remaining = result.bank_transfer?.totals?.remaining;
        if (typeof remaining === "number") setAmount(String(remaining));
      }
    } catch (e) {
      if (version === generation.current) setError((e as Error).message);
    } finally {
      if (version === generation.current) setLoading(false);
    }
  };
  const refreshList = async (version = generation.current) => {
    const data = await api("/admin/bank-transfers");
    if (version === generation.current) setRows(data.bank_transfers || []);
  };
  useEffect(() => {
    let active = true;
    api("/admin/bank-transfers")
      .then((r) => {
        if (active) setRows(r.bank_transfers || []);
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      generation.current++;
    };
  }, []);
  const run = async (job: () => Promise<void>) => {
    if (busy) return;
    const version = generation.current,
      id = selectedId;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await job();
      if (version !== generation.current) return;
      const data = await api(base(id));
      if (version === generation.current) {
        setDetail(data);
        setNotice("Bank transfer tracking refreshed");
        await refreshList();
      }
    } catch (e) {
      if (version === generation.current) setError((e as Error).message);
    } finally {
      if (version === generation.current) setBusy(false);
    }
  };
  const state = detail?.bank_transfer,
    order = detail?.order;
  const totals = state?.totals || {};
  const currency = order?.currency_code || "eur";
  const business = !!order?.metadata?.b2b_context;
  return (
    <div className="flex flex-col gap-6" data-bank-transfers-admin>
      <Container>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Heading>Bank transfers</Heading>
            <Text>
              Review proof of transfer and record received funds separately.
            </Text>
          </div>
          <Button
            variant="secondary"
            disabled={loading || busy}
            onClick={() => {
              setError("");
              void refreshList().catch((e) => setError(e.message));
            }}
          >
            Refresh bank transfers
          </Button>
        </div>
      </Container>
      {error && (
        <Container>
          <Text role="alert" className="text-ui-fg-error">
            {error}
          </Text>
        </Container>
      )}
      {notice && <Text role="status">{notice}</Text>}
      <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(240px,1fr)_minmax(0,2fr)]">
        <Container className="flex min-w-0 flex-col gap-3">
          <Heading level="h2">Orders</Heading>
          {!rows.length && !loading ? (
            <Text>
              No bank transfers to track. Orders placed with the bank transfer
              provider will appear here.
            </Text>
          ) : (
            rows.map((row) => (
              <button
                key={row.order_id}
                data-bank-order={row.order_id}
                disabled={busy}
                className={`rounded-md border p-4 text-left ${selectedId === row.order_id ? "border-ui-border-interactive bg-ui-bg-subtle" : "border-ui-border-base"}`}
                onClick={() => void choose(row.order_id)}
              >
                <strong>
                  Order {row.order?.display_id || row.order_id.slice(-8)}
                </strong>
                <Text size="small">{row.message || "Awaiting transfer"}</Text>
                <Text size="small">
                  {money(
                    row.order?.total ?? row.totals?.total,
                    row.order?.currency_code,
                  )}
                </Text>
              </button>
            ))
          )}
        </Container>
        {selectedId ? (
          <Container
            className="flex min-w-0 flex-col gap-6"
            data-bank-transfer-detail
          >
            {loading ? (
              <div
                className="h-24 animate-pulse rounded-lg bg-ui-bg-subtle"
                aria-label="Loading bank transfer"
              />
            ) : (
              detail && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <Heading level="h2">
                      Order {order?.display_id || selectedId.slice(-8)}
                    </Heading>
                    <Badge>{state?.message || "Awaiting transfer"}</Badge>
                  </div>
                  <Text>
                    Transfer reference:{" "}
                    {state?.reference || order?.display_id || selectedId}
                  </Text>
                  <div className="grid gap-4 md:grid-cols-3">
                    <div>
                      <Text size="small">Order total</Text>
                      <Text weight="plus">
                        {money(totals.total ?? order?.total, currency)}
                      </Text>
                    </div>
                    <div>
                      <Text size="small">Recorded funds</Text>
                      <Text weight="plus" data-bank-paid>
                        {money(totals.paid, currency)}
                      </Text>
                    </div>
                    <div>
                      <Text size="small">Remaining balance</Text>
                      <Text weight="plus" data-bank-remaining>
                        {money(totals.remaining, currency)}
                      </Text>
                    </div>
                  </div>
                  <section className="flex flex-col gap-4">
                    <Heading level="h3">Customer proof of transfer</Heading>
                    {(detail.proofs || []).length ? (
                      detail.proofs.map((proof: Row) => (
                        <div
                          key={proof.id}
                          className="flex min-w-0 flex-wrap items-center justify-between gap-4"
                        >
                          <Text className="min-w-0 break-words">
                            {proof.filename}
                          </Text>
                          <Button
                            variant="secondary"
                            disabled={busy}
                            onClick={() => {
                              const version = generation.current;
                              void run(() =>
                                download(
                                  `${base()}/proof/${encodeURIComponent(proof.id)}/download`,
                                  proof.filename,
                                  () => generation.current === version,
                                ),
                              );
                            }}
                          >
                            Download proof
                          </Button>
                        </div>
                      ))
                    ) : (
                      <Text>No proof submitted.</Text>
                    )}
                    <Label htmlFor="bank-review-reason">
                      Review reason
                      <Input
                        id="bank-review-reason"
                        value={reason}
                        maxLength={1000}
                        disabled={busy}
                        onChange={(e) => setReason(e.target.value)}
                      />
                    </Label>
                    <div className="flex flex-wrap gap-4">
                      {(
                        [
                          ["approve", "Accept proof"],
                          ["reject", "Request new proof"],
                        ] as const
                      ).map(([action, label]) => (
                        <Button
                          key={action}
                          variant={
                            action === "approve" ? "primary" : "secondary"
                          }
                          disabled={busy || !(detail.proofs || []).length}
                          onClick={() =>
                            void run(async () => {
                              await api(`${base()}/review`, "POST", {
                                action,
                                ...(reason.trim()
                                  ? { reason: reason.trim() }
                                  : {}),
                              });
                            })
                          }
                        >
                          {label}
                        </Button>
                      ))}
                    </div>
                    <Text size="small">
                      Accepting proof does not mark any payment as received.
                    </Text>
                    {state?.review_reason && (
                      <Text>Latest reason: {state.review_reason}</Text>
                    )}
                  </section>
                  {business ? (
                    <Text>
                      This company order has its own commercial terms. Record
                      funds through its schedule in Company Payment Options.
                    </Text>
                  ) : (
                    <form
                      className="flex flex-col gap-4"
                      data-bank-receipt-form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const signature = `${selectedId}:${amount}:${reference.trim()}`;
                        if (signature !== receiptKey.current.signature)
                          receiptKey.current = {
                            signature,
                            key: crypto.randomUUID(),
                          };
                        void run(async () => {
                          await api(`${base()}/receipts`, "POST", {
                            amount: Number(amount),
                            reference: reference.trim(),
                            idempotency_key: receiptKey.current.key,
                          });
                          setReference("");
                          setAmount("");
                          receiptKey.current = { signature: "", key: "" };
                        });
                      }}
                    >
                      <Heading level="h3">Record received funds</Heading>
                      <Text size="small">
                        This action records funds the merchant has received. It
                        does not move money in a bank account.
                      </Text>
                      <div className="grid gap-4 md:grid-cols-2">
                        <Label htmlFor="bank-receipt-amount">
                          Amount received ({currency.toUpperCase()})
                          <Input
                            id="bank-receipt-amount"
                            type="number"
                            min="0"
                            step="any"
                            required
                            disabled={busy || totals.remaining === 0}
                            value={amount}
                            onChange={(e) => setAmount(e.target.value)}
                          />
                        </Label>
                        <Label htmlFor="bank-receipt-reference">
                          Transfer reference
                          <Input
                            id="bank-receipt-reference"
                            maxLength={500}
                            required
                            disabled={busy || totals.remaining === 0}
                            value={reference}
                            onChange={(e) => setReference(e.target.value)}
                          />
                        </Label>
                      </div>
                      <div>
                        <Button
                          type="submit"
                          disabled={
                            busy ||
                            totals.remaining === 0 ||
                            !amount ||
                            Number(amount) <= 0 ||
                            !reference.trim()
                          }
                        >
                          {busy ? "Saving…" : "Record received funds"}
                        </Button>
                      </div>
                    </form>
                  )}
                </>
              )
            )}
          </Container>
        ) : (
          <Container>
            <Heading level="h2">Select an order</Heading>
            <Text>
              Open an order to review its proof of transfer and remaining
              balance.
            </Text>
          </Container>
        )}
      </div>
    </div>
  );
};
export default BankTransfers;
export const config = defineRouteConfig({ label: "Bank transfers" });
