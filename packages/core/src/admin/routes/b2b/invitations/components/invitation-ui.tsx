import { EllipsisHorizontal } from "@medusajs/icons";
import { Button, DropdownMenu, IconButton, Input, Label, StatusBadge, Text, toast } from "@medusajs/ui";
import { Link, useOutletContext } from "react-router-dom";
import { coreLabel } from "../../../../i18n/core-labels";
import type { Row } from "../../../../lib/api";

export type InvitationReceipt = { invitation: Row; invitation_url?: string };
export type InvitationsContext = {
  refresh: () => void;
  revision: number;
  receipt: InvitationReceipt | null;
  clearReceipt: () => void;
  act: (invitation: Row, action: "retry" | "revoke") => Promise<void>;
  busy: boolean;
  canUpdate: boolean;
  issuanceReady: boolean;
  settings: { loading: boolean; error: string; refresh: () => void; config?: { invitations_enabled?: boolean; accept_url?: string | null } };
};
export const useInvitations = () => useOutletContext<InvitationsContext>();
export function InvitationAvailability({ settings: suppliedSettings, newCustomersOnly = false }: { settings?: InvitationsContext["settings"]; newCustomersOnly?: boolean } = {}) {
  const context = useInvitations();
  const settings = suppliedSettings ?? context.settings;
  if (settings.loading) return <Text size="small" role="status">{coreLabel("Loading invitation settings…")}</Text>;
  if (settings.error) return <div className="flex flex-col gap-y-2"><Text size="small" role="alert" className="text-ui-fg-error">{coreLabel("Invitation settings could not be loaded.")}</Text><div><Button type="button" size="small" variant="secondary" onClick={settings.refresh}>{coreLabel("Retry")}</Button></div></div>;
  const paused = !settings.config?.invitations_enabled;
  const unconfigured = !settings.config?.accept_url;
  if (!paused && !unconfigured) return null;
  return <div className="flex flex-col gap-y-3" role="status">
    {paused && <Text size="small" className="text-ui-fg-subtle">{coreLabel(newCustomersOnly ? "Customers without an account need invitations to be enabled." : "Invitations are turned off. Allow invitations in Company access settings.")}</Text>}
    {unconfigured && <Text size="small" className="text-ui-fg-subtle">{coreLabel(newCustomersOnly ? "Your storefront integration must connect the invitation page before new customers can be invited." : "Invitation links are not configured. Ask your administrator to connect the store's invitation page.")}</Text>}
    {(paused || unconfigured) && <div><Button size="small" variant="secondary" asChild><Link to="/settings/company-access">{coreLabel("Company access")}</Link></Button></div>}
  </div>;
}
export const deliveryLabels: Record<string, string> = { not_sent: "Not sent", sent: "Sent", failed: "Failed" };
const deliveryMessages: Record<string, string> = { notifications_disabled: "Email delivery is disabled.", accept_url_required: "Invitations are not configured. Contact your administrator.", notification_provider_failed: "The invitation email could not be sent." };
export const deliveryMessage = (code?: string | null) => code ? coreLabel(deliveryMessages[code] || "Invitation delivery is unavailable.") : "";
export function InvitationDelivery({ status }: { status?: string }) {
  return <StatusBadge color={status === "sent" ? "green" : status === "failed" ? "red" : "grey"}>{coreLabel(deliveryLabels[status || ""] || "Unknown")}</StatusBadge>;
}
export function InvitationActions({ invitation, onDetails, onAction, canUpdate, busy, issuanceReady }: {
  invitation: Row; onDetails?: () => void; onAction: (action: "retry" | "revoke") => void;
  canUpdate: boolean; busy: boolean; issuanceReady: boolean;
}) {
  const mutable = canUpdate && ["pending", "expired"].includes(invitation.status);
  if (!onDetails && !mutable) return null;
  return <DropdownMenu>
    <DropdownMenu.Trigger asChild><IconButton variant="transparent" size="small" aria-label={coreLabel("Actions for {{email}}", { email: invitation.email || coreLabel("Invitation") })} disabled={busy} onClick={event => event.stopPropagation()}><EllipsisHorizontal /></IconButton></DropdownMenu.Trigger>
    <DropdownMenu.Content>
      {onDetails && <DropdownMenu.Item onClick={event => { event.stopPropagation(); onDetails(); }}>{coreLabel("View details")}</DropdownMenu.Item>}
      {onDetails && mutable && <DropdownMenu.Separator />}
      {mutable && <DropdownMenu.Item disabled={busy || !issuanceReady} onClick={event => { event.stopPropagation(); onAction("retry"); }}>{coreLabel("Renew invitation")}</DropdownMenu.Item>}
      {mutable && <DropdownMenu.Item className="text-ui-fg-error" disabled={busy} onClick={event => { event.stopPropagation(); onAction("revoke"); }}>{coreLabel("Revoke")}</DropdownMenu.Item>}
    </DropdownMenu.Content>
  </DropdownMenu>;
}

/** Issuance responses live only in the open drawer's React state/context. Never
 * put the private URL in the route, router history, storage or a GET request. */
export function InvitationReceiptView({ receipt }: { receipt: InvitationReceipt }) {
  return <div className="flex flex-col gap-y-4">
    <Text size="small" weight="plus" className="break-all">{receipt.invitation.email}</Text>
    <div className="flex items-center justify-between gap-4"><Text size="small" className="text-ui-fg-subtle">{coreLabel("Delivery")}</Text><InvitationDelivery status={receipt.invitation.delivery_status} /></div>
    {receipt.invitation.delivery_error && <Text size="small" className="text-ui-fg-subtle">{deliveryMessage(receipt.invitation.delivery_error)}</Text>}
    {receipt.invitation_url && <div className="flex flex-col gap-y-2">
      <Label htmlFor="private-invitation-link">{coreLabel("Private link to copy")}</Label>
      <Input id="private-invitation-link" readOnly value={receipt.invitation_url} onFocus={event => event.currentTarget.select()} />
      <Text size="small" className="text-ui-fg-subtle">{coreLabel("Copy this private link before closing. It will not be shown again.")}</Text>
      <div><Button type="button" size="small" variant="secondary" onClick={async () => {
        try { await navigator.clipboard.writeText(receipt.invitation_url!); toast.success(coreLabel("Link copied")); }
        catch { toast.error(coreLabel("Select and copy the private link manually.")); }
      }}>{coreLabel("Copy link")}</Button></div>
    </div>}
  </div>;
}
