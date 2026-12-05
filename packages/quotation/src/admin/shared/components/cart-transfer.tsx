import {
  Button,
  Drawer,
  Heading,
  Label,
  Skeleton,
  Text,
  Textarea,
} from "@medusajs/ui";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { label, useResource } from "../lib/api";
import {
  loadTransferAttempt,
  saveTransferAttempt,
  submitTransferAttempt,
  transferStorageKey,
  type TransferAttempt,
} from "../lib/cart-transfer";

export function PrepareCartDraft({
  companyId,
  cartId,
}: {
  companyId: string;
  cartId: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        size="small"
        variant="secondary"
        disabled={!companyId}
        onClick={() => setOpen(true)}
      >
        Prepare draft from cart
      </Button>
      {open && (
        <TransferDrawer
          companyId={companyId}
          cartId={cartId}
          close={() => setOpen(false)}
        />
      )}
    </>
  );
}
function TransferDrawer({
  companyId,
  cartId,
  close,
}: {
  companyId: string;
  cartId: string;
  close: () => void;
}) {
  const navigate = useNavigate();
  const preview = useResource(
    `/admin/b2b/companies/${encodeURIComponent(companyId)}/carts/${encodeURIComponent(cartId)}/transfer-preview`,
  );
  const [justification, setJustification] = useState("");
  const [stored] = useState(() => {
    try {
      return {
        attempt: loadTransferAttempt(sessionStorage, companyId, cartId),
        error: "",
      };
    } catch (e) {
      return { attempt: null, error: (e as Error).message };
    }
  });
  const [attempt, setAttempt] = useState<TransferAttempt | null>(
    stored.attempt,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(stored.error);
  const [status, setStatus] = useState("");
  const [purchaseState, setPurchaseState] = useState("");
  const data = preview.data;
  async function submit() {
    if (stored.error) return;
    setBusy(true);
    setError("");
    try {
      const pending: TransferAttempt = attempt || {
        key: crypto.randomUUID(),
        companyId,
        body: {
          cart_id: cartId,
          intent: "prepared_order",
          expected_fingerprint: data!.fingerprint,
          justification: justification.trim(),
          ...(data!.default_customer_id
            ? { customer_id: data!.default_customer_id }
            : {}),
        },
      };
      saveTransferAttempt(sessionStorage, pending);
      setAttempt(pending);
      const result = await submitTransferAttempt(pending);
      const next = {
        ...pending,
        ...(result.transfer?.id ? { transferId: result.transfer.id } : {}),
      };
      saveTransferAttempt(sessionStorage, next);
      setAttempt(next);
      setStatus(result.transfer?.status || "processing");
      setPurchaseState(result.source_cart?.purchase_state || "");
      if (
        result.transfer?.status === "completed" &&
        result.proposition?.draft_order_id
      ) {
        sessionStorage.removeItem(transferStorageKey(companyId, cartId));
        navigate(`/b2b/draft-orders/${result.proposition.draft_order_id}`);
        close();
      } else if (result.message) setError(result.message);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Drawer
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <Drawer.Content>
        <form
          className="flex h-full flex-col"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <Drawer.Header>
            <Drawer.Title>Prepare draft from cart</Drawer.Title>
          </Drawer.Header>
          <Drawer.Body className="flex flex-col gap-4">
            <Text size="small">
              Transfer this cart to a private native B2B draft. The source cart
              becomes reserved. Sharing the draft is a separate action.
            </Text>
            {preview.loading ? (
              <Skeleton className="h-16 w-full" />
            ) : (
              <>
                <Heading level="h2">Transfer preview</Heading>
                <Text>Cart: {cartId}</Text>
                <Text>
                  Source state: {label(purchaseState || data?.purchase_state)}
                </Text>
                {(data?.blockers || []).length > 0 && !attempt && (
                  <Text role="alert">
                    {data!.blockers.map(label).join(", ")}
                  </Text>
                )}
                {!data?.default_customer_id && !attempt && (
                  <Text role="alert">
                    This cart needs a registered Company buyer before it can be
                    prepared.
                  </Text>
                )}
              </>
            )}
            {attempt ? (
              <Text>
                A transfer attempt is recorded for this cart. Retry uses the
                same request and cannot create a duplicate draft.
              </Text>
            ) : (
              <>
                <Label htmlFor="cart-transfer-justification">
                  Internal justification
                </Label>
                <Textarea
                  id="cart-transfer-justification"
                  required
                  maxLength={2000}
                  value={justification}
                  onChange={(e) => setJustification(e.target.value)}
                />
              </>
            )}
            {status && (
              <Text role="status">
                Transfer: {label(status)}.{" "}
                {status === "processing"
                  ? "Check status to continue safely."
                  : "The source state above is authoritative."}
              </Text>
            )}
            {status === "failed" && purchaseState === "open" && (
              <Button
                size="small"
                variant="secondary"
                type="button"
                onClick={() => {
                  try {
                    sessionStorage.removeItem(
                      transferStorageKey(companyId, cartId),
                    );
                    setAttempt(null);
                    setStatus("");
                    setPurchaseState("");
                    setError("");
                    preview.refresh();
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                Review a new transfer attempt
              </Button>
            )}
            {(error || preview.error) && (
              <Text role="alert" className="text-ui-fg-error">
                {error || preview.error}
              </Text>
            )}
          </Drawer.Body>
          <Drawer.Footer>
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={close}
            >
              Close
            </Button>
            <Button
              type="submit"
              isLoading={busy}
              disabled={
                !!stored.error ||
                (!attempt &&
                  (!data?.eligible ||
                    !data?.default_customer_id ||
                    !justification.trim()))
              }
            >
              {attempt ? "Check / retry transfer" : "Prepare private draft"}
            </Button>
          </Drawer.Footer>
        </form>
      </Drawer.Content>
    </Drawer>
  );
}
