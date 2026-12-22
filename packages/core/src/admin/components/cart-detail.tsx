import { CartStatusBadge } from "./cart-status-badge";
import { CartDraftAction } from "@mantajs/core/admin-draft-host";
import { ActionMenu } from "@medusajs/dashboard/components";
import { ArrowPath } from "@medusajs/icons";
import { useEffect, useState } from "react";
import { useResource } from "../lib/api";
import { CartActivitySection } from "../commerce/cart-activity-section";
import { getI18n, useTranslation } from "react-i18next";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { Button, Container, Copy, Heading, Skeleton, Text } from "@medusajs/ui";
import { Link } from "react-router-dom";
import type { Row } from "../lib/api";
import { CartItemsSection } from "../commerce/cart-items-section";
import { IdentityLink } from "../commerce/identity-link";

export function CartTimestamp({ value }: { value?: string | Date | null }) {
  if (!value) return <>—</>;
  const timestamp = new Date(value);
  if (Number.isNaN(timestamp.getTime())) return <>—</>;
  let locale = "en";
  try { locale = Intl.getCanonicalLocales(getI18n()?.language || "en")[0] || "en"; } catch { /* date fallback */ }
  return <time dateTime={timestamp.toISOString()} title={timestamp.toISOString()}>{new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(timestamp)}</time>;
}
const cartPersonName = (creator: any) => [creator?.first_name, creator?.last_name].filter(Boolean).join(" ").trim();
const labels: Record<string, string> = { created: "cartCreated", updated: "cartUpdated", held: "cartHeld", released: "cartReleased", transferred: "cartTransferred", completed: "cartCompleted", ordered: "orderPlaced", transfer_requested: "transferRequested", contact_updated: "contactUpdated", items_added: "itemsAdded", item_updated: "itemUpdated", items_deleted: "itemsDeleted", promotions_updated: "promotionsUpdated", shipping_updated: "shippingUpdated", taxes_updated: "taxesUpdated", payment_collection_created: "paymentCollectionCreated", payment_session_created: "paymentSessionCreated", payment_session_updated: "paymentSessionUpdated", customer_attached: "customerAttached" };
export function CartActivity({ cart }: { cart: Row }) {
  const { t } = useTranslation();
  const [offset, setOffset] = useState(0);
  const [actions, setActions] = useState<any[]>([]);
  const { data, loading, error } = useResource<{ activity: any[]; count: number; limit: number; offset: number }>(`/admin/b2b/carts/${encodeURIComponent(cart.id)}/activity?limit=20&offset=${offset}`);
  useEffect(() => { if (data) setActions(previous => [...new Map([...previous, ...data.activity].map(row => [row.id, row])).values()]); }, [data]);
  const persisted = [...new Map([...actions, ...(data?.activity || [])].map(row => [row.id, row])).values()];
  const kinds = new Set(persisted.map(row => row.kind));
  const fullHistoryLoaded = !!data && persisted.length >= data.count;
  const milestones = (fullHistoryLoaded ? cart.activity || [] : []).filter((row: any) => !kinds.has(row.kind) && !(persisted.length && row.kind === "updated") && !(kinds.has("completed") && row.kind === "ordered"));
  const events = [...persisted, ...milestones].sort((a: any, b: any) => b.at.localeCompare(a.at));
  const activities = events.map((event: any) => {
    const name = cartPersonName(event.actor);
    const actorPath = event.actor?.id ? event.actor.type === "customer" ? `/b2b/buyers/${encodeURIComponent(event.actor.id)}` : event.actor.type === "user" ? `/settings/users/${encodeURIComponent(event.actor.id)}` : undefined : undefined;
    return { id: event.id || `${event.kind}:${event.at}`, title: t(`b2b.cartDetail.${labels[event.kind] || "unknown"}`), timestamp: event.at, children: <div className="flex flex-col gap-y-2 text-ui-fg-subtle">
      {event.recorded ? <div className="flex items-center gap-x-2 text-sm"><Text size="small">{t("fields.by")}</Text>{name ? <IdentityLink name={name} to={actorPath} /> : <Text size="small">{t(`b2b.cartDetail.${event.actor?.type === "customer" ? "buyer" : event.actor?.type === "user" ? "merchant" : "unknownActor"}`)}</Text>}</div> : <Text size="small">{t("b2b.cartDetail.historicalMilestone")}</Text>}
      {event.details?.items?.map((line: any, index: number) => {
        const product = cart.items?.find((item: any) => item.id === line.item_id) ?? (line.variant_id ? cart.items?.find((item: any) => item.variant_id === line.variant_id) : undefined);
        const label = line.label || product?.title || product?.product_title || t("b2b.cartDetail.item");
        return <Text key={line.item_id || line.variant_id || index} size="small">{label}{line.before_quantity !== undefined && line.after_quantity !== undefined ? ` · ${line.before_quantity} → ${line.after_quantity}` : line.quantity !== undefined ? ` × ${line.quantity}` : ""}</Text>;
      })}
      {event.details?.quantity !== undefined && <Text size="small">{t("fields.quantity")}: {event.details.quantity}</Text>}
      {event.details?.order_id && <PermissionGuard permission="order:read"><Link className="text-ui-fg-subtle transition-fg hover:text-ui-fg-base" to={`/b2b/orders/${encodeURIComponent(event.details.order_id)}`}>{t("b2b.cartDetail.order")}</Link></PermissionGuard>}
    </div> };
  });
  return <CartActivitySection activities={activities}>
    {error && <Text size="small" className="text-ui-fg-error">{error}</Text>}
    {loading && <Skeleton className="h-5 w-32" />}
    {!events.length && !loading && <Text size="small" className="text-ui-fg-subtle">{t("b2b.cartDetail.noActivity")}</Text>}
    {data && offset + data.limit < data.count && <Button size="small" variant="secondary" disabled={loading} onClick={() => setOffset(offset + data.limit)}>{t("b2b.cartDetail.loadEarlier")}</Button>}
  </CartActivitySection>;
}
export const cartActivityKey = (cart: Row) => `${cart.id}:${cart.last_activity_at || ""}:${cart.updated_at || ""}`;
export function CartDetail({ cart, onRefresh, refreshing = false }: { cart: Row; onRefresh?: () => void; refreshing?: boolean }) {
  const { t } = useTranslation();
  const state = cart.completed_at ? "completed" : ["open", "held", "transferred"].includes(cart.purchase_state?.state) ? cart.purchase_state.state : "unknown";
  const name = cartPersonName(cart.buyer);
  return <div className="flex w-full flex-col items-start gap-x-4 gap-y-3 xl:grid xl:grid-cols-[minmax(0,1fr)_440px]">
    <div className="flex w-full min-w-0 flex-col gap-y-3">
      <Container className="flex items-center justify-between gap-4 px-6 py-4">
        <div className="flex min-w-0 flex-col gap-y-1"><Heading level="h1">{cart.company?.name || t("b2b.cartDetail.unavailableCompany")}</Heading><Text size="small" className="text-ui-fg-subtle">{t("b2b.cartDetail.created")} · <CartTimestamp value={cart.created_at} /></Text></div>
        <div className="flex flex-wrap items-center justify-end gap-3"><CartStatusBadge cart={cart} />{onRefresh && <ActionMenu groups={[{ actions: [{ label: t("b2b.cartDetail.refresh"), icon: <ArrowPath />, disabled: refreshing, onClick: onRefresh }] }]} />}</div>
      </Container>
      <CartItemsSection cart={cart}>
        {cart.company_id && (state === "open" || state === "held") && <CartDraftAction companyId={cart.company_id} cartId={cart.id} state={state} />}
      </CartItemsSection>
    </div>
    <div className="flex w-full flex-col gap-y-3 xl:mt-0">
      <Container className="divide-y p-0">
        <div className="px-6 py-4"><Heading level="h2">{t("b2b.cartDetail.company")}</Heading></div>
        <div className="grid grid-cols-2 items-center px-6 py-4 text-ui-fg-subtle">
          <Text size="small" leading="compact" weight="plus">{t("fields.name")}</Text>
          <IdentityLink name={cart.company?.name || t("b2b.cartDetail.unavailableCompany")} to={`/b2b/companies/${encodeURIComponent(cart.company_id)}`} />
        </div>
        <PermissionGuard permission="customer:read"><div className="grid grid-cols-2 items-start px-6 py-4 text-ui-fg-subtle">
          <Text size="small" leading="compact" weight="plus">{t("b2b.cartDetail.buyer")}</Text>
          <div className="flex min-w-0 flex-col gap-y-2">{cart.buyer ? <>
            <IdentityLink name={name || t("b2b.cartDetail.unknownBuyer")} to={`/b2b/buyers/${encodeURIComponent(cart.buyer.id)}`} />
            {cart.buyer.email && <div className="grid grid-cols-[1fr_20px] items-start gap-x-2"><Text size="small" leading="compact" className="break-all text-ui-fg-subtle">{cart.buyer.email}</Text><Copy content={cart.buyer.email} className="text-ui-fg-muted" /></div>}
          </> : <Text size="small" className="text-ui-fg-subtle">{t("b2b.cartDetail.unknownBuyer")}</Text>}</div>
        </div></PermissionGuard>
        {(cart.contact || cart.email) && (cart.contact || cart.email) !== cart.buyer?.email && <PermissionGuard permission="customer:read"><div className="grid grid-cols-2 items-start px-6 py-4 text-ui-fg-subtle"><Text size="small" leading="compact" weight="plus">{t("b2b.cartDetail.contact")}</Text><Text size="small" leading="compact" className="break-all">{cart.contact || cart.email}</Text></div></PermissionGuard>}
        <div className="grid grid-cols-2 items-center px-6 py-4 text-ui-fg-subtle"><Text size="small" leading="compact" weight="plus">{t("b2b.cartDetail.lastActivity")}</Text><Text size="small" leading="compact"><CartTimestamp value={cart.last_activity_at} /></Text></div>
      </Container>
      <CartActivity key={cartActivityKey(cart)} cart={cart} />
    </div>
  </div>;
}
