import { DataTableStatusCell } from "./native-table-status-cell";
import { getI18n } from "react-i18next";
import { StatusBadge, Text } from "@medusajs/ui";
import { coreLabel } from "../i18n/core-labels";
import { date } from "../lib/api";

export const invitationStatusColor = (status: unknown): "green" | "orange" | "red" | "grey" =>
  status === "accepted" ? "green" : status === "pending" ? "orange" : status === "revoked" ? "red" : "grey";
export const invitationStatusLabels: Record<string, string> = { pending: "Pending", accepted: "Accepted", expired: "Expired", revoked: "Revoked" };
export function InvitationStatusCell({ status, badge = false }: { status?: string | null; badge?: boolean }) {
  if (!status) return <>—</>;
  const color = invitationStatusColor(status);
  const value = coreLabel(invitationStatusLabels[status] || "Unknown");
  return badge ? <StatusBadge className="whitespace-nowrap" color={color}>{value}</StatusBadge> : <DataTableStatusCell color={color}>{value}</DataTableStatusCell>;
}
export function InvitationActorCell({ actor, at, compact = false }: { actor: any; at?: string | Date | null; compact?: boolean }) {
  const issuedAt = at ? new Date(at) : null;
  let locale = "en";
  try { locale = Intl.getCanonicalLocales(getI18n()?.language || "en")[0] || "en"; } catch { /* use the same fallback as Core date formatting */ }
  const time = issuedAt && !Number.isNaN(issuedAt.getTime()) ? new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(issuedAt) : null;
  const typeLabel = actor?.type === "merchant" ? coreLabel("Merchant") : actor?.type === "company_member" ? coreLabel("Company member") : coreLabel("Unknown issuer");
  const fullName = [actor?.first_name, actor?.last_name].filter(Boolean).join(" ").trim() || actor?.name?.trim();
  const identity = fullName && !fullName.includes("@") ? fullName : typeLabel;
  return <div className="flex min-w-0 max-w-64 flex-col gap-y-0.5">
    <Text size="small" weight="plus" className="truncate" title={identity}>{identity}</Text>
    {!compact && identity !== typeLabel && <Text size="small" className="text-ui-fg-subtle">{typeLabel}</Text>}
    {!compact && at && <Text size="small" className="text-ui-fg-subtle"><time dateTime={time ? issuedAt!.toISOString() : undefined} title={time ? issuedAt!.toISOString() : String(at)}><span className="block whitespace-nowrap tabular-nums">{date(at)}</span>{time && <span className="block whitespace-nowrap tabular-nums">{time}</span>}</time></Text>}
  </div>;
}
export const invitationStatusFilter = () => [{
  id: "status", type: "radio" as const, label: coreLabel("Status"),
  options: Object.entries(invitationStatusLabels).map(([value, label]) => ({ value, label: coreLabel(label) })),
}];

/** Same compact, clipped text treatment as the native Customer email cell.
 * The full email remains available to assistive technology and native hover. */
export function InvitationRecipientCell({ email }: { email?: string | null }) {
  return <Text size="small" weight="plus" className="max-w-64 truncate" title={email || undefined}>{email || "—"}</Text>;
}
export function InvitationTimestamp({ value }: { value?: string | Date | null }) {
  if (!value) return <>—</>;
  const timestamp = new Date(value);
  if (Number.isNaN(timestamp.getTime())) return <>—</>;
  let locale = "en";
  try { locale = Intl.getCanonicalLocales(getI18n()?.language || "en")[0] || "en"; } catch { /* use the date-format fallback */ }
  return <time dateTime={timestamp.toISOString()} title={timestamp.toISOString()}>{new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(timestamp)}</time>;
}
