import { getI18n } from "react-i18next";
import { StatusBadge, Text } from "@medusajs/ui";
import { coreLabel } from "../i18n/core-labels";
import { date } from "../lib/api";

export const invitationStatusColor = (status: unknown): "green" | "orange" | "red" | "grey" =>
  status === "accepted" ? "green" : status === "pending" ? "orange" : status === "revoked" ? "red" : "grey";
export const invitationStatusLabels: Record<string, string> = { pending: "Pending", accepted: "Accepted", expired: "Expired", revoked: "Revoked" };
export function InvitationStatusCell({ status }: { status?: string | null }) {
  return status ? <StatusBadge color={invitationStatusColor(status)}>{coreLabel(invitationStatusLabels[status] || "Unknown")}</StatusBadge> : <>—</>;
}
export function InvitationActorCell({ actor, at }: { actor: any; at?: string | Date | null }) {
  const issuedAt = at ? new Date(at) : null;
  let locale = "en";
  try { locale = Intl.getCanonicalLocales(getI18n()?.language || "en")[0] || "en"; } catch { /* use the same fallback as Core date formatting */ }
  const time = issuedAt && !Number.isNaN(issuedAt.getTime()) ? new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(issuedAt) : null;
  const identity = actor?.name || actor?.email || coreLabel("Unknown issuer");
  return <div className="flex w-40 min-w-0 max-w-40 flex-col gap-y-0.5">
    <Text size="small" weight="plus" className="truncate" title={identity}>{identity}</Text>
    {actor?.name && actor?.email && <Text size="small" className="truncate text-ui-fg-subtle" title={actor.email}>{actor.email}</Text>}
    {actor?.type && actor.type !== "unknown" && <Text size="small" className="text-ui-fg-subtle">{coreLabel(actor.type === "merchant" ? "Merchant" : "Company member")}</Text>}
    {at && <Text size="small" className="text-ui-fg-subtle"><time dateTime={time ? issuedAt!.toISOString() : undefined} title={time ? issuedAt!.toISOString() : String(at)}><span className="block whitespace-nowrap tabular-nums">{date(at)}</span>{time && <span className="block whitespace-nowrap tabular-nums">{time}</span>}</time></Text>}
  </div>;
}
export const invitationStatusFilter = () => [{
  id: "status", type: "radio" as const, label: coreLabel("Status"),
  options: Object.entries(invitationStatusLabels).map(([value, label]) => ({ value, label: coreLabel(label) })),
}];

/** Same compact, clipped text treatment as the native Customer email cell.
 * The full email remains available to assistive technology and native hover. */
export function InvitationRecipientCell({ email }: { email?: string | null }) {
  return <Text size="small" weight="plus" className="w-40 max-w-40 truncate" title={email || undefined}>{email || "—"}</Text>;
}
