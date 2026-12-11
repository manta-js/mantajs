import { useState } from "react";
import {
  Button,
  Container,
  Heading,
  Skeleton,
  Text,
  usePrompt,
} from "@medusajs/ui";
import { Link, useParams, useNavigate } from "react-router-dom";
import { CommercialSnapshot } from "./cart-snapshot";
import { cartContact } from "../lib/cart-contact";
import { api, useResource } from "../lib/api";
export function CartDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const prompt = usePrompt();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [attempt] = useState(() => {
    const key = `b2b:cart-draft:${id}`;
    try {
      const previous = sessionStorage.getItem(key);
      if (previous) return previous;
      const next = crypto.randomUUID();
      sessionStorage.setItem(key, next);
      return next;
    } catch {
      return crypto.randomUUID();
    }
  });
  const result = useResource(`/admin/b2b/carts/${id}`);
  if (result.error)
    return (
      <Container>
        <Text role="alert">{result.error}</Text>
        <Button onClick={result.refresh}>Retry</Button>
      </Container>
    );
  const cart = result.data?.cart;
  if (!cart) return <Skeleton className="h-40 w-full" />;
  const contact = cartContact(cart);
  return (
    <div className="flex flex-col gap-4">
      <Container className="divide-y p-0">
        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div>
            <Heading><Link className="hover:underline" to={`/b2b/companies/${cart.company_id}`}>{cart.company?.name || "Unknown company"}</Link></Heading>
            <Text size="small" className="text-ui-fg-subtle">Company cart</Text>
          </div>
          <div className="flex flex-wrap gap-2">
            {(["copy", "transfer"] as const).map((mode) => (
              <Button
                key={mode}
                size="small"
                variant="secondary"
                isLoading={busy}
                disabled={
                  busy ||
                  cart.completed_at ||
                  cart.purchase_state?.state !== "open"
                }
                onClick={async () => {
                  if (
                    mode === "transfer" &&
                    !(await prompt({
                      title: "Transfer cart to draft",
                      description:
                        "This cart will stop accepting customer changes and checkout. The draft remains private until explicitly shared.",
                      confirmText: "Transfer cart",
                      cancelText: "Cancel",
                    }))
                  )
                    return;
                  setBusy(true);
                  setError("");
                  try {
                    const result = await api<{ draft_order_id: string }>(
                      `/admin/b2b/carts/${id}/draft`,
                      "POST",
                      { mode, idempotency_key: `${attempt}:${mode}` },
                    );
                    navigate(`/b2b/draft-orders/${result.draft_order_id}`);
                  } catch (cause) {
                    setError((cause as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {mode === "copy" ? "Copy to draft" : "Transfer to draft"}
              </Button>
            ))}
            <Button size="small" variant="secondary" asChild>
              <Link to="/b2b/carts">Back to carts</Link>
            </Button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4 px-6 py-4">
          <Text size="small" className="text-ui-fg-subtle">Contact</Text>
          <div>
            <Text size="small" weight="plus">{contact.name}</Text>
            {contact.email && <Text size="small" className="text-ui-fg-subtle">{contact.email}</Text>}
          </div>
        </div>
      </Container>
      {error && <Text role="alert">{error}</Text>}
      <CommercialSnapshot snapshot={cart} />
    </div>
  );
}
