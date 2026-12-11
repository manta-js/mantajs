import { invitationErrorMessage } from "../../../lib/invitation-error-message";
import { coreLabel, useCoreLocale } from "../../../i18n/core-labels";
import { PermissionGuard, usePermissions } from "@medusajs/dashboard/hooks";
import { AdmissionCompanyPicker } from "../../../components/admission-company-picker";
import { useState } from "react";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { useSearchParams, Link } from "react-router-dom";
import { Button, Container, Heading, Input, Label, Text, createDataTableColumnHelper, usePrompt } from "@medusajs/ui";
import { InvitationActorCell, InvitationRecipientCell, InvitationStatusCell, invitationStatusFilter } from "../../../components/invitation-cells";
import { RemoteTable } from "../../../components/table";
import { api, useResource, date, type Row } from "../../../lib/api";
const column = createDataTableColumnHelper<Row>();
const deliveryLabels: Record<string, string> = { not_sent: "Not sent", sent: "Sent", failed: "Failed" };
const deliveryMessages: Record<string, string> = { notifications_disabled: "Email delivery is disabled.", accept_url_required: "Set the storefront acceptance URL.", notification_provider_failed: "The email provider could not deliver this invitation." };
const deliveryMessage = (code?: string | null) => code ? coreLabel(deliveryMessages[code] || "Check your email provider settings.") : "";
const Invitations = () => {
  useCoreLocale();
  const { hasPermission } = usePermissions();
  const canUpdate = hasPermission("b2b_company:update");
  const prompt = usePrompt();
  const [params, setParams] = useSearchParams();
  const selected = params.get("company_id") || "";
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision(value => value + 1);
  const settings = useResource("/admin/b2b/admission-settings");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false), [failure, setFailure] = useState(""), [delivery, setDelivery] = useState<any>(null);
  async function act(path: string, input: unknown) {
    if (!canUpdate) return;
    if (path.endsWith("/retry") && !(await prompt({ title: coreLabel("Renew invitation?"), description: coreLabel("The previous link will expire. A new invitation link will be prepared."), confirmText: coreLabel("Renew invitation"), cancelText: coreLabel("Cancel") }))) return;
    if (path.endsWith("/revoke") && !(await prompt({ title: coreLabel("Revoke invitation?"), description: coreLabel("The invitation link will no longer grant access. Existing memberships are preserved."), confirmText: coreLabel("Revoke"), cancelText: coreLabel("Cancel") }))) return;
    setBusy(true); setFailure(""); setDelivery(null);
    try { const result = await api(path, "POST", input); setDelivery(result); if (!path.endsWith("/retry") && !path.endsWith("/revoke")) setEmail(""); refresh(); settings.refresh(); }
    catch (error) { setFailure(invitationErrorMessage((error as Error).message)); refresh(); settings.refresh(); } finally { setBusy(false); }
  }
  const config = settings.data?.admission_settings;
  const issuanceReady = !!config?.invitations_enabled && !!config?.accept_url;
  return <div className="flex flex-col gap-y-4">
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between gap-4 px-6 py-4"><div><Heading level="h1">{coreLabel("Team invitations")}</Heading>
        <Text size="small" className="text-ui-fg-subtle">{coreLabel("Follow invitations sent by merchants and company members. Access starts when the invited customer accepts.")}</Text></div><Button size="small" variant="secondary" asChild><Link to="/settings/company-access">{coreLabel("Access settings")}</Link></Button>
      </div>
      <div className="flex flex-col gap-y-3 px-6 py-4">
      <Label htmlFor="invitation-company">{coreLabel("Company")}</Label><AdmissionCompanyPicker disabled={busy} id="invitation-company" value={selected} onChange={value => {
        setParams(previous => {
          const next = new URLSearchParams(previous);
          if (value) next.set("company_id", value); else next.delete("company_id");
          next.delete("invitation_offset"); next.delete("table:invitations"); return next;
        }, { replace: true });
        setEmail(""); setDelivery(null); setFailure("");
      }} />
      <div className="flex items-center gap-x-3"><Link className="text-ui-fg-interactive text-small" to="/b2b/companies">{coreLabel("Find a company")}</Link></div>
      </div>
      {selected && canUpdate && <form className="flex flex-col gap-y-3 px-6 py-4" onSubmit={event => { event.preventDefault(); void act(`/admin/b2b/companies/${encodeURIComponent(selected)}/invitations`, { email }); }}>
        <Label htmlFor="invitation-email">{coreLabel("Team member email")}</Label><Input id="invitation-email" type="email" value={email} onChange={event => setEmail(event.target.value)} />
        <div><Button size="small" type="submit" disabled={busy || !issuanceReady || !email.trim()}>{coreLabel("Prepare invitation")}</Button></div>
      </form>}
      {failure && <div className="px-6 py-4"><Text size="small" role="alert">{failure}</Text></div>}
      {settings.error && <div className="flex items-center justify-between gap-4 px-6 py-4"><Text size="small" role="alert">{coreLabel("Unable to load invitation settings: {{message}}", { message: settings.error })}</Text><Button size="small" variant="secondary" onClick={settings.refresh}>{coreLabel("Retry settings")}</Button></div>}
      {!settings.loading && !settings.error && !issuanceReady && <div className="px-6 py-4"><Text size="small" className="text-ui-fg-subtle">{coreLabel("New invitations and link renewal are paused.")} <Link className="text-ui-fg-interactive" to="/settings/company-access">{coreLabel("Review company access settings")}</Link>.</Text></div>}
      {delivery?.invitation && <div className="flex flex-col gap-y-3 px-6 py-4"><Text size="small">{coreLabel("Delivery")}: {coreLabel(deliveryLabels[delivery.invitation.delivery_status] || "Unknown")}{delivery.invitation.delivery_error && ` · ${deliveryMessage(delivery.invitation.delivery_error)}`}</Text>{delivery.invitation_url && <><Label htmlFor="manual-invitation">{coreLabel("Private link to copy")}</Label><Input id="manual-invitation" readOnly value={delivery.invitation_url} /></>}</div>}
    </Container>
    {selected && <RemoteTable
      key={selected}
      title={coreLabel("Invitations")}
      description={coreLabel("People who have been invited to join this company. Invitations and active memberships are tracked separately.")}
      path={`/admin/b2b/companies/${encodeURIComponent(selected)}/invitations`}
      collection="invitations"
      emptyState={{ heading: coreLabel("No invitations yet"), description: coreLabel("Invitations sent by merchants or company members will appear here.") }} pageSize={20} refreshKey={revision}
      enableSorting filters={invitationStatusFilter()}
      columns={[
        column.accessor("email", { header: coreLabel("Recipient"), enableSorting: true, cell: ({ getValue }) => <InvitationRecipientCell email={getValue()} /> }),
        column.display({ id: "issuer", header: coreLabel("Created by"), cell: ({ row }) => <InvitationActorCell actor={row.original.issuer} at={row.original.created_at} /> }),
        column.accessor("token_issued_at", { header: coreLabel("Last issued"), enableSorting: true, cell: ({ row }) => <InvitationActorCell actor={row.original.last_issuer} at={row.original.token_issued_at} /> }),
        column.accessor("status", { header: coreLabel("Status"), cell: ({ getValue }) => <InvitationStatusCell status={getValue()} /> }),
        column.display({ id: "delivery", header: coreLabel("Delivery"), cell: ({ row }) => <Text size="small">{coreLabel(deliveryLabels[row.original.delivery_status] || "Unknown")}<span className="text-ui-fg-subtle"> · {coreLabel("{{count}} attempts", { count: row.original.delivery_attempts ?? 0 })}</span>{row.original.delivery_error && <span className="block text-ui-fg-subtle">{deliveryMessage(row.original.delivery_error)}</span>}</Text> }),
        column.accessor("expires_at", { header: coreLabel("Expires"), enableSorting: true, cell: ({ getValue }) => date(getValue()) }),
        column.accessor("accepted_at", { header: coreLabel("Accepted"), enableSorting: true, cell: ({ getValue }) => getValue() ? date(getValue()) : "—" }),
        column.accessor("revoked_at", { header: coreLabel("Revoked by"), enableSorting: true, cell: ({ row }) => row.original.status === "revoked" ? <InvitationActorCell actor={row.original.revoker} at={row.original.revoked_at} /> : "—" }),
        column.display({ id: "actions", header: coreLabel("Actions"), cell: ({ row }) => canUpdate && ["pending", "expired"].includes(row.original.status) ? <div className="flex gap-x-2"><Button size="small" variant="secondary" disabled={busy || !issuanceReady} onClick={() => act(`/admin/b2b/invitations/${row.original.id}/retry`, {})}>{coreLabel("Renew invitation")}</Button><Button size="small" variant="secondary" disabled={busy} onClick={() => act(`/admin/b2b/invitations/${row.original.id}/revoke`, {})}>{coreLabel("Revoke")}</Button></div> : null }),
      ]}
    />}
  </div>;
};
const GuardedPage = () => <PermissionGuard permission="b2b_company:read"><Invitations /></PermissionGuard>;
export default GuardedPage;

export const config = defineRouteConfig({ label: "b2b.core.team_invitations", translationNs: "translation", permissions: ["b2b_company:read"], rank: 6 });
export const handle = { breadcrumb: () => coreLabel("Team invitations") };
