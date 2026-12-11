import { coreLabel, useCoreLocale } from "../../../i18n/core-labels";
import { PermissionGuard, usePermissions } from "@medusajs/dashboard/hooks";
import { AdmissionCompanyPicker } from "../../../components/admission-company-picker";
import { useState } from "react";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { useSearchParams, Link } from "react-router-dom";
import { StatusBadge, Button, Container, Heading, Input, Label, Text, Table, usePrompt } from "@medusajs/ui";
import { api, useResource, date } from "../../../lib/api";
const invitationLabels: Record<string, string> = { pending: "Pending", accepted: "Accepted", expired: "Expired", revoked: "Revoked" };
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
  const requestedOffset = Number(params.get("invitation_offset") || 0);
  const offset = Number.isSafeInteger(requestedOffset) && requestedOffset >= 0 ? requestedOffset : 0;
  const setOffset = (value: number) => setParams(previous => {
    const next = new URLSearchParams(previous);
    if (value) next.set("invitation_offset", String(value)); else next.delete("invitation_offset");
    return next;
  }, { replace: true });
  const { data, error, refresh } = useResource(selected ? `/admin/b2b/companies/${encodeURIComponent(selected)}/invitations?limit=20&offset=${offset}` : null);
  const settings = useResource("/admin/b2b/admission-settings");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false), [failure, setFailure] = useState(""), [delivery, setDelivery] = useState<any>(null);
  async function act(path: string, input: unknown) {
    if (!canUpdate) return;
    if (path.endsWith("/retry") && !(await prompt({ title: coreLabel("Renew invitation?"), description: coreLabel("The previous link will expire. A new invitation link will be prepared."), confirmText: coreLabel("Renew invitation"), cancelText: coreLabel("Cancel") }))) return;
    if (path.endsWith("/revoke") && !(await prompt({ title: coreLabel("Revoke invitation?"), description: coreLabel("The invitation link will no longer grant access. Existing memberships are preserved."), confirmText: coreLabel("Revoke"), cancelText: coreLabel("Cancel") }))) return;
    setBusy(true); setFailure(""); setDelivery(null);
    try { const result = await api(path, "POST", input); setDelivery(result); if (!path.endsWith("/retry") && !path.endsWith("/revoke")) setEmail(""); refresh(); settings.refresh(); }
    catch (error) { setFailure((error as Error).message); refresh(); settings.refresh(); } finally { setBusy(false); }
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
          next.delete("invitation_offset"); return next;
        }, { replace: true });
        setEmail(""); setDelivery(null); setFailure("");
      }} />
      <div className="flex items-center gap-x-3"><Link className="text-ui-fg-interactive text-small" to="/b2b/companies">{coreLabel("Find a company")}</Link></div>
      </div>
      {selected && canUpdate && <form className="flex flex-col gap-y-3 px-6 py-4" onSubmit={event => { event.preventDefault(); void act(`/admin/b2b/companies/${encodeURIComponent(selected)}/invitations`, { email }); }}>
        <Label htmlFor="invitation-email">{coreLabel("Team member email")}</Label><Input id="invitation-email" type="email" value={email} onChange={event => setEmail(event.target.value)} />
        <div><Button size="small" type="submit" disabled={busy || !issuanceReady || !email.trim()}>{coreLabel("Prepare invitation")}</Button></div>
      </form>}
      {(error || failure) && <div className="px-6 py-4"><Text size="small" role="alert">{failure || error}</Text></div>}
      {settings.error && <div className="flex items-center justify-between gap-4 px-6 py-4"><Text size="small" role="alert">{coreLabel("Unable to load invitation settings: {{message}}", { message: settings.error })}</Text><Button size="small" variant="secondary" onClick={settings.refresh}>{coreLabel("Retry settings")}</Button></div>}
      {!settings.loading && !settings.error && !issuanceReady && <div className="px-6 py-4"><Text size="small" className="text-ui-fg-subtle">{coreLabel("New invitations and link renewal are paused.")} <Link className="text-ui-fg-interactive" to="/settings/company-access">{coreLabel("Review company access settings")}</Link>.</Text></div>}
      {delivery?.invitation && <div className="flex flex-col gap-y-3 px-6 py-4"><Text size="small">{coreLabel("Delivery")}: {coreLabel(deliveryLabels[delivery.invitation.delivery_status] || "Unknown")}{delivery.invitation.delivery_error && ` · ${deliveryMessage(delivery.invitation.delivery_error)}`}</Text>{delivery.invitation_url && <><Label htmlFor="manual-invitation">{coreLabel("Private link to copy")}</Label><Input id="manual-invitation" readOnly value={delivery.invitation_url} /></>}</div>}
      {selected && data && data.invitations.length > 0 && <div className="overflow-x-auto"><Table><Table.Header><Table.Row><Table.HeaderCell>{coreLabel("Recipient")}</Table.HeaderCell><Table.HeaderCell>{coreLabel("Issued by")}</Table.HeaderCell><Table.HeaderCell>{coreLabel("Status")}</Table.HeaderCell><Table.HeaderCell>{coreLabel("Delivery")}</Table.HeaderCell><Table.HeaderCell>{coreLabel("Expires")}</Table.HeaderCell><Table.HeaderCell>{coreLabel("Accepted")}</Table.HeaderCell><Table.HeaderCell>{coreLabel("Actions")}</Table.HeaderCell></Table.Row></Table.Header><Table.Body>
      {data.invitations.map((row: any) => <Table.Row key={row.id}>
        <Table.Cell><Text size="small" weight="plus">{row.email}</Text></Table.Cell>
        <Table.Cell><Text size="small" weight="plus">{row.issuer?.name || row.issuer?.email || coreLabel("Unknown issuer")}</Text>{row.issuer?.name && row.issuer?.email && <Text size="small" className="text-ui-fg-subtle">{row.issuer.email}</Text>}<Text size="small" className="text-ui-fg-subtle">{coreLabel(row.issuer?.type === "merchant" ? "Merchant" : row.issuer?.type === "company_member" ? "Company member" : "Unknown issuer")}</Text></Table.Cell>
        <Table.Cell><StatusBadge color={row.status === "accepted" ? "green" : row.status === "pending" ? "orange" : row.status === "revoked" ? "red" : "grey"}>{coreLabel(invitationLabels[row.status] || "Unknown")}</StatusBadge></Table.Cell>
        <Table.Cell><Text size="small">{coreLabel(deliveryLabels[row.delivery_status] || "Unknown")}<span className="text-ui-fg-subtle"> · {coreLabel("{{count}} attempts", { count: row.delivery_attempts ?? 0 })}</span>{row.delivery_error && <span className="block text-ui-fg-subtle">{deliveryMessage(row.delivery_error)}</span>}</Text></Table.Cell>
        <Table.Cell>{date(row.expires_at)}</Table.Cell><Table.Cell>{row.accepted_at ? date(row.accepted_at) : "—"}</Table.Cell>
        <Table.Cell>{canUpdate && ["pending", "expired"].includes(row.status) && <div className="flex gap-x-2"><Button size="small" variant="secondary" disabled={busy || !issuanceReady} onClick={() => act(`/admin/b2b/invitations/${row.id}/retry`, {})}>{coreLabel("Renew invitation")}</Button><Button size="small" variant="secondary" disabled={busy} onClick={() => act(`/admin/b2b/invitations/${row.id}/revoke`, {})}>{coreLabel("Revoke")}</Button></div>}</Table.Cell>
      </Table.Row>)}
      </Table.Body></Table></div>}
      {selected && data && !data.invitations.length && <div className="px-6 py-4"><Text size="small" className="text-ui-fg-subtle">{coreLabel("No invitations for this company.")}</Text></div>}
      {selected && data && <div className="flex items-center gap-x-3 px-6 py-4"><Button variant="secondary" size="small" disabled={busy || offset === 0} onClick={() => setOffset(Math.max(0, offset - 20))}>{coreLabel("Previous")}</Button><Text size="small" className="text-ui-fg-subtle">{coreLabel("{{from}}–{{to}} of {{count}}", { from: offset + (data.invitations.length ? 1 : 0), to: offset + data.invitations.length, count: data.count })}</Text><Button variant="secondary" size="small" disabled={busy || offset + 20 >= data.count} onClick={() => setOffset(offset + 20)}>{coreLabel("Next")}</Button></div>}
    </Container>
  </div>;
};
const GuardedPage = () => <PermissionGuard permission="b2b_company:read"><Invitations /></PermissionGuard>;
export default GuardedPage;

export const config = defineRouteConfig({ label: "b2b.core.team_invitations", translationNs: "translation", permissions: ["b2b_company:read"], rank: 6 });
export const handle = { breadcrumb: () => coreLabel("Team invitations") };
