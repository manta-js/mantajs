import { getI18n, useTranslation } from "react-i18next";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { Button, Container, Copy, Heading, StatusBadge, Text } from "@medusajs/ui";
import { Link } from "react-router-dom";
import type { Row } from "../lib/api";
import { CartItemsSection } from "../commerce/cart-items-section";

export function CartTimestamp({ value }: { value?: string | Date | null }) {
  if (!value) return <>—</>;
  const timestamp = new Date(value);
  if (Number.isNaN(timestamp.getTime())) return <>—</>;
  let locale = "en";
  try { locale = Intl.getCanonicalLocales(getI18n()?.language || "en")[0] || "en"; } catch { /* date fallback */ }
  return <time dateTime={timestamp.toISOString()} title={timestamp.toISOString()}>{new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(timestamp)}</time>;
}
const creatorName = (creator: any) => [creator?.first_name, creator?.last_name].filter(Boolean).join(" ").trim();
const labels: Record<string, string> = { created: "cartCreated", updated: "cartUpdated", held: "cartHeld", released: "cartReleased", transferred: "cartTransferred", completed: "cartCompleted", ordered: "orderPlaced" };
export function CartActivity({ cart }: { cart: Row }) {
  const { t } = useTranslation();
  const events = cart.activity || [];
  return <Container className="flex flex-col gap-y-6 px-6 py-4">
    <Heading level="h2">{t("b2b.cartDetail.activity")}</Heading>
    <ol className="flex flex-col gap-y-5">{events.map((event: any) => <li key={`${event.kind}:${event.at}`} className="relative flex gap-x-3">
      <span className="bg-ui-bg-interactive mt-1.5 size-2 shrink-0 rounded-full" aria-hidden />
      <div className="flex min-w-0 flex-col gap-y-1">
        <Text size="small" weight="plus">{t(`b2b.cartDetail.${labels[event.kind] || "unknown"}`)}</Text>
        <Text size="small" className="text-ui-fg-subtle"><CartTimestamp value={event.at} /></Text>
        {event.kind === "created" && event.actor_id && event.actor_id === cart.creator?.id && creatorName(cart.creator) && <PermissionGuard permission="customer:read"><Text size="small" className="text-ui-fg-subtle">{creatorName(cart.creator)}</Text></PermissionGuard>}
        {event.kind === "ordered" && cart.checkout && <PermissionGuard permission="order:read"><Link className="text-ui-fg-interactive text-small hover:underline" to={`/b2b/orders/${encodeURIComponent(cart.checkout.order_id)}`}>#{cart.checkout.display_id ?? t("b2b.cartDetail.order")}</Link>{cart.checkout.actor && <Text size="small" className="text-ui-fg-subtle">{cart.checkout.actor.name || t(`b2b.cartDetail.${cart.checkout.actor.type === "user" ? "merchant" : cart.checkout.actor.type === "customer" ? "buyer" : "system"}`)}</Text>}</PermissionGuard>}
      </div>
    </li>)}</ol>
    <Text size="small" className="text-ui-fg-muted">{t(events.length ? "b2b.cartDetail.activityHint" : "b2b.cartDetail.noActivity")}</Text>
  </Container>;
}
export function CartDetail({ cart, onRefresh, refreshing = false }: { cart: Row; onRefresh?: () => void; refreshing?: boolean }) {
  const { t } = useTranslation();
  const state = cart.completed_at ? "completed" : ["open", "held", "transferred"].includes(cart.purchase_state?.state) ? cart.purchase_state.state : "unknown";
  const name = creatorName(cart.creator);
  return <div className="flex w-full flex-col items-start gap-x-4 gap-y-3 xl:grid xl:grid-cols-[minmax(0,1fr)_440px]">
    <div className="flex w-full min-w-0 flex-col gap-y-3">
      <Container className="flex items-center justify-between gap-4 px-6 py-4">
        <div className="flex min-w-0 flex-col gap-y-1"><Heading level="h1"><Link className="hover:underline" to={`/b2b/companies/${encodeURIComponent(cart.company_id)}`}>{cart.company?.name || t("b2b.cartDetail.unavailableCompany")}</Link></Heading><Text size="small" className="text-ui-fg-subtle">{t("b2b.cartDetail.created")} · <CartTimestamp value={cart.created_at} /></Text></div>
        <div className="flex items-center gap-x-3"><StatusBadge color={state === "completed" ? "green" : state === "held" ? "orange" : "grey"}>{t(`b2b.cartDetail.${state}`)}</StatusBadge>{onRefresh && <Button size="small" variant="secondary" disabled={refreshing} onClick={onRefresh}>{t("b2b.cartDetail.refresh")}</Button>}</div>
      </Container>
      <CartItemsSection cart={cart} />
    </div>
    <div className="flex w-full flex-col gap-y-3 xl:mt-0">
      <Container className="divide-y p-0">
        <div className="px-6 py-4"><Heading level="h2">{t("b2b.cartDetail.company")}</Heading></div>
        <div className="px-6 py-4"><Link className="text-small text-ui-fg-interactive hover:underline" to={`/b2b/companies/${encodeURIComponent(cart.company_id)}`}>{cart.company?.name || t("b2b.cartDetail.unavailableCompany")}</Link></div>
        <PermissionGuard permission="customer:read"><div className="flex flex-col gap-y-2 px-6 py-4"><Text size="small" weight="plus">{t("b2b.cartDetail.creator")}</Text>{cart.creator ? <>
          <Link className="text-small text-ui-fg-interactive hover:underline" to={`/b2b/buyers/${encodeURIComponent(cart.creator.id)}`}>{name || t("b2b.cartDetail.unknownCreator")}</Link>
          {cart.creator.email && <div className="flex min-w-0 items-center justify-between gap-x-2"><Text size="small" className="break-all text-ui-fg-subtle">{cart.creator.email}</Text><Copy content={cart.creator.email} /></div>}
        </> : <Text size="small" className="text-ui-fg-subtle">{t("b2b.cartDetail.unknownCreator")}</Text>}</div></PermissionGuard>
        {(cart.contact || cart.email) && (cart.contact || cart.email) !== cart.creator?.email && <PermissionGuard permission="customer:read"><div className="flex flex-col gap-y-2 px-6 py-4"><Text size="small" weight="plus">{t("b2b.cartDetail.contact")}</Text><Text size="small" className="break-all text-ui-fg-subtle">{cart.contact || cart.email}</Text></div></PermissionGuard>}
        <div className="flex flex-col gap-y-2 px-6 py-4"><Text size="small" weight="plus">{t("b2b.cartDetail.lastActivity")}</Text><Text size="small" className="text-ui-fg-subtle"><CartTimestamp value={cart.last_activity_at} /></Text></div>
      </Container>
      <CartActivity cart={cart} />
    </div>
  </div>;
}
