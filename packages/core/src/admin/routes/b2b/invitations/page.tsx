import { AdmissionCompanyPicker } from "../../../components/admission-company-picker";
import { useState } from "react";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { useSearchParams, Link } from "react-router-dom";
import { Button, Container, Heading, Input, Label, Text, Switch, Select } from "@medusajs/ui";
import { api, useResource, date } from "../../../lib/api";
const Invitations = () => {
  const [params] = useSearchParams();
  const [company, setCompany] = useState(params.get("company_id") || ""), [selected, setSelected] = useState(params.get("company_id") || "");
  const [offset, setOffset] = useState(0);
  const { data, error, refresh } = useResource(selected ? `/admin/b2b/companies/${encodeURIComponent(selected)}/invitations?limit=20&offset=${offset}` : null);
  const settings = useResource("/admin/b2b/admission-settings");
  const [email, setEmail] = useState(""), [acceptUrl, setAcceptUrl] = useState<string | null>(null), [enabled, setEnabled] = useState<boolean | null>(null);
  const [mode, setMode] = useState<string | null>(null), [invitationsEnabled, setInvitationsEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false), [failure, setFailure] = useState(""), [delivery, setDelivery] = useState<any>(null);
  async function act(path: string, input: unknown) {
    setBusy(true); setFailure(""); setDelivery(null);
    try { const result = await api(path, "POST", input); setDelivery(result); refresh(); settings.refresh(); }
    catch (error) { setFailure((error as Error).message); refresh(); settings.refresh(); } finally { setBusy(false); }
  }
  const config = settings.data?.admission_settings;
  const issuanceReady = !!config?.invitations_enabled && !!config?.accept_url;
  return <div className="flex flex-col gap-y-4">
    <Container className="flex flex-col gap-y-4"><Heading level="h1">Company invitations</Heading>
      <Text>Merchant invitations activate access only after a Customer accepts. Expired and revoked invitations grant nothing. Revoking an accepted invitation does not revoke its Buyer.</Text>
      <Link to="/b2b/companies">Find a company</Link>
      <Label htmlFor="invitation-company">Company</Label><AdmissionCompanyPicker id="invitation-company" value={company} onChange={setCompany} />
      <Button variant="secondary" disabled={busy || !company.trim()} onClick={() => { setSelected(company.trim()); setOffset(0); setDelivery(null); refresh(); }}>Load invitations</Button>
      {selected && <form className="flex flex-col gap-y-4" onSubmit={event => { event.preventDefault(); void act(`/admin/b2b/companies/${encodeURIComponent(selected)}/invitations`, { email }); }}>
        <Label htmlFor="invitation-email">Employee email</Label><Input id="invitation-email" type="email" required value={email} onChange={event => setEmail(event.target.value)} />
        <Button type="submit" disabled={busy || !issuanceReady}>Prepare invitation</Button>
      </form>}
      {(error || failure) && <Text role="alert">{failure || error}</Text>}
      {delivery?.invitation && <><Text>Delivery: {delivery.invitation.delivery_status} · {delivery.invitation.delivery_error || "No delivery error"}</Text>{delivery.invitation_url && <><Label htmlFor="manual-invitation">Private link to copy</Label><Input id="manual-invitation" readOnly value={delivery.invitation_url} /></>}</>}
      {data?.invitations?.map((row: any) => <div key={row.id} className="flex flex-col gap-y-2 border-t pt-4"><Text>{row.email} · {row.status} · expires {date(row.expires_at)}</Text><Text>Delivery: {row.delivery_status} · attempts {row.delivery_attempts} · {row.delivery_error || ""}</Text>{["pending", "expired"].includes(row.status) && <div className="flex gap-x-2"><Button size="small" disabled={busy || !issuanceReady} onClick={() => act(`/admin/b2b/invitations/${row.id}/retry`, {})}>Rotate link and retry</Button><Button size="small" variant="secondary" disabled={busy} onClick={() => act(`/admin/b2b/invitations/${row.id}/revoke`, {})}>Revoke</Button></div>}</div>)}
      {data && !data.invitations.length && <Text>No invitations for this company.</Text>}
      {data && <div className="flex gap-x-2"><Button variant="secondary" size="small" disabled={busy || offset === 0} onClick={() => setOffset(Math.max(0, offset - 20))}>Previous</Button><Text>{offset + (data.invitations.length ? 1 : 0)}–{offset + data.invitations.length} of {data.count}</Text><Button variant="secondary" size="small" disabled={busy || offset + 20 >= data.count} onClick={() => setOffset(offset + 20)}>Next</Button></div>}
    </Container>
    <Container className="flex flex-col gap-y-4"><Heading level="h2">Admission and invitation settings</Heading>
      <Label htmlFor="registration-mode">Company registration</Label>
      <Select value={mode ?? config?.registration_mode ?? "review"} onValueChange={setMode}>
        <Select.Trigger id="registration-mode"><Select.Value /></Select.Trigger><Select.Content>
          <Select.Item value="review">Review requests, then invite (default)</Select.Item><Select.Item value="immediate">Immediate access to a new company</Select.Item><Select.Item value="invitation_only">Merchant invitations only</Select.Item>
        </Select.Content>
      </Select>
      <Label htmlFor="invitations-enabled">Allow new invitations and link rotation</Label><Switch id="invitations-enabled" checked={invitationsEnabled ?? config?.invitations_enabled ?? true} onCheckedChange={setInvitationsEnabled} />
      <Text>Existing links stay valid until expiry or explicit revocation. Registration changes never revoke existing Buyers. Review requests stay pending until invitations are enabled and an acceptance URL is configured.</Text>
      {!issuanceReady && <Text>Approval and new invitations are paused. Enable invitations and configure the storefront acceptance URL to resume.</Text>}
      <Text>Invitation emails include ready-to-send content for the native Medusa email provider. Cloud supplies the provider automatically when no other email provider is configured; external recipients require a verified sender domain. Outside Cloud, configure a provider such as Resend. Set the acceptance URL, then enable email notifications.</Text>
      {settings.error && <Text role="alert">{settings.error}</Text>}
      <Label htmlFor="invitation-accept-url">Storefront acceptance URL</Label><Input id="invitation-accept-url" type="url" placeholder="https://shop.example/business/invitations/accept" value={acceptUrl ?? config?.accept_url ?? ""} onChange={event => setAcceptUrl(event.target.value)} />
      <Label htmlFor="invitation-notifications">Enable configured email notifications</Label><Switch id="invitation-notifications" checked={enabled ?? config?.enabled ?? false} onCheckedChange={setEnabled} />
      <Button disabled={busy || !config} onClick={() => act("/admin/b2b/admission-settings", { registration_mode: mode ?? config?.registration_mode ?? "review", invitations_enabled: invitationsEnabled ?? config?.invitations_enabled ?? true, enabled: enabled ?? config?.enabled ?? false, accept_url: (acceptUrl ?? config?.accept_url ?? "").trim() || null })}>Save admission settings</Button>
      {delivery?.admission_settings && <Text>Admission settings saved.</Text>}
    </Container>
  </div>;
};
export default Invitations;

export const config = defineRouteConfig({ label: "Invitations", rank: 6 });
export const handle = { breadcrumb: () => "Invitations" };
