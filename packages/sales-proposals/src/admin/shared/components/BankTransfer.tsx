import { Button, Container, Heading, Label, Text, Input } from "@medusajs/ui";
import { useEffect, useRef, useState } from "react";
type Row = Record<string, any>;
export function BankTransfer({
  quote,
  companyId,
  onRefresh,
}: {
  quote: Row;
  companyId: string;
  onRefresh: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [reason, setReason] = useState("");
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const state = quote.bank_transfer_state;
  const proofs: Row[] = quote.bank_transfer_proofs || [];
  if (!state && !proofs.length) return null;
  const base = `/admin/b2b/companies/${encodeURIComponent(companyId)}/orders/${encodeURIComponent(quote.order_id || quote.draft_order_id)}`;
  const run = async (job: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await job();
      if (active.current) await onRefresh();
    } catch (e) {
      if (active.current) setError((e as Error).message);
    } finally {
      if (active.current) setBusy(false);
    }
  };
  const download = async (proof: Row) => {
    const response = await fetch(
      `${base}/bank-transfer-proof/${encodeURIComponent(proof.id)}/download`,
      { credentials: "include", cache: "no-store" },
    );
    if (!response.ok) throw new Error("Unable to download proof of transfer");
    const url = URL.createObjectURL(await response.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = proof.filename || "proof-of-transfer";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };
  return (
    <Container className="flex flex-col gap-4" data-bank-transfer-panel>
      <Heading level="h2">Bank transfer review</Heading>
      {state && (
        <>
          <Text role="status">{state.message}</Text>
          <Text size="small">
            Preparation:{" "}
            {state.preparation_allowed
              ? "allowed under bank transfer rules"
              : "blocked"}
            . The payment tracking below shows funds actually received.
          </Text>
        </>
      )}
      {error && (
        <Text role="alert" className="text-ui-fg-error">
          {error}
        </Text>
      )}
      {proofs.length ? (
        proofs.map((proof) => (
          <div
            className="flex flex-wrap items-center justify-between gap-4"
            key={proof.id}
          >
            <Text>
              {proof.filename} ·{" "}
              {proof.created_at
                ? new Date(proof.created_at).toLocaleString("en-GB")
                : "Proof submitted"}
            </Text>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void run(() => download(proof))}
            >
              Download proof
            </Button>
          </div>
        ))
      ) : (
        <Text>No proof submitted.</Text>
      )}
      {quote.status === "confirmed" && state && (
        <>
          <Label>
            Decision reason (optional)
            <Input
              value={reason}
              maxLength={1000}
              disabled={busy}
              onChange={(e) => setReason(e.target.value)}
            />
          </Label>
          <div className="flex flex-wrap gap-4">
            {(
              [
                [
                  "approve",
                  state.acceptance === "merchant"
                    ? "Approve order"
                    : "Accept proof",
                ],
                ["reject", "Request new proof"],
              ] as const
            ).map(([action, label]) => (
              <Button
                key={action}
                variant={action === "approve" ? "primary" : "secondary"}
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const response = await fetch(
                      `${base}/bank-transfer-review`,
                      {
                        method: "POST",
                        credentials: "include",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          action,
                          ...(reason.trim() ? { reason: reason.trim() } : {}),
                        }),
                      },
                    );
                    const data = await response.json();
                    if (!response.ok)
                      throw new Error(
                        data.message || "Unable to save the decision",
                      );
                  })
                }
              >
                {label}
              </Button>
            ))}
          </div>
          <Text size="small">
            This decision does not mark the order as paid. Only record funds
            actually received in payment tracking.
          </Text>
        </>
      )}
    </Container>
  );
}
