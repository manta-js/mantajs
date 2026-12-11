import { useState } from "react";
import { useTranslation } from "react-i18next";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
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
  const { t } = useTranslation();
  const navigate = useNavigate();
  const prompt = usePrompt();
  const [busy, setBusy] = useState<"copy" | "transfer" | null>(null);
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
        <Button onClick={result.refresh}>{t("actions.retry")}</Button>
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
            <Heading><Link className="hover:underline" to={`/b2b/companies/${encodeURIComponent(cart.company_id)}`}>{cart.company?.name || t("b2b.orders.companyUnavailable")}</Link></Heading>
            <Text size="small" className="text-ui-fg-subtle">{t("b2b.orders.companyCart")}</Text>
          </div>
          <div className="flex flex-wrap gap-2">
            <PermissionGuard permissions={["order:create", "b2b_company:update"]} requireAll>{(["copy", "transfer"] as const).map((mode) => (
              <Button
                key={mode}
                size="small"
                variant="secondary"
                isLoading={busy === mode}
                disabled={
                  !!busy ||
                  cart.completed_at ||
                  cart.purchase_state?.state !== "open"
                }
                onClick={async () => {
                  if (
                    mode === "transfer" &&
                    !(await prompt({
                      title: t("b2b.orders.transferCartTitle"),
                      description:
                        t("b2b.orders.transferCartDescription"),
                      confirmText: t("b2b.orders.transferCart"),
                      cancelText: t("actions.cancel"),
                    }))
                  )
                    return;
                  setBusy(mode);
                  setError("");
                  try {
                    const result = await api<{ draft_order_id: string }>(
                      `/admin/b2b/carts/${id}/draft`,
                      "POST",
                      { mode, idempotency_key: `${attempt}:${mode}` },
                    );
                    // A successful copy finishes this intent. A later explicit copy
                    // starts a new one; failed/lost responses retain the same key.
                    if (mode === "copy") { try { sessionStorage.removeItem(`b2b:cart-draft:${id}`); } catch { /* Optional browser storage. */ } }
                    navigate(`/b2b/draft-orders/${result.draft_order_id}`);
                  } catch (cause) {
                    setError((cause as Error).message);
                  } finally {
                    setBusy(null);
                  }
                }}
              >
                {t(mode === "copy" ? "b2b.orders.copyToDraft" : "b2b.orders.transferToDraft")}
              </Button>
            ))}</PermissionGuard>
            <Button size="small" variant="secondary" asChild>
              <Link to="/b2b/carts">{t("b2b.orders.backToCarts")}</Link>
            </Button>
          </div>
        </div>
        <PermissionGuard permission="customer:read"><div className="grid grid-cols-2 gap-4 px-6 py-4">
          <Text size="small" className="text-ui-fg-subtle">{t("b2b.orders.contact")}</Text>
          <div>
            <Text size="small" weight="plus">{contact.name}</Text>
            {contact.email && contact.email !== contact.name && <Text size="small" className="text-ui-fg-subtle">{contact.email}</Text>}
          </div>
        </div></PermissionGuard>
      </Container>
      {error && <Text role="alert">{error}</Text>}
      <CommercialSnapshot snapshot={cart} />
    </div>
  );
}
