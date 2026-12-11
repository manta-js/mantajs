import { AdmissionCompanyPicker } from "../../../components/admission-company-picker";
import { useState } from "react";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { useSearchParams, Link } from "react-router-dom";
import { Badge, Button, Container, Heading, Input, Label, Text, Switch, Select } from "@medusajs/ui";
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
    <Container className="divide-y p-0">
      <div className="px-6 py-4"><Heading level="h1">Team invitations</Heading>
        <Text size="small" className="text-ui-fg-subtle">Follow invitations sent by merchants and company members. Access starts when the invited customer accepts.</Text>
      </div>
      <div className="flex flex-col gap-y-3 px-6 py-4">
      <Label htmlFor="invitation-company">Company</Label><AdmissionCompanyPicker id="invitation-company" value={company} onChange={setCompany} />
      <div className="flex items-center gap-x-3"><Button size="small" variant="secondary" disabled={busy || !company.trim()} onClick={() => { setSelected(company.trim()); setOffset(0); setDelivery(null); refresh(); }}>Load invitations</Button><Link className="text-ui-fg-interactive text-small" to="/b2b/companies">Find a company</Link></div>
      </div>
      {selected && <form className="flex flex-col gap-y-3 px-6 py-4" onSubmit={event => { event.preventDefault(); void act(`/admin/b2b/companies/${encodeURIComponent(selected)}/invitations`, { email }); }}>
        <Label htmlFor="invitation-email">Employee email</Label><Input id="invitation-email" type="email" required value={email} onChange={event => setEmail(event.target.value)} />
        <div><Button size="small" type="submit" disabled={busy || !issuanceReady}>Prepare invitation</Button></div>
      </form>}
      {(error || failure) && <div className="px-6 py-4"><Text size="small" role="alert">{failure || error}</Text></div>}
      {delivery?.invitation && <div className="flex flex-col gap-y-3 px-6 py-4"><Text size="small">Delivery: {delivery.invitation.delivery_status} · {delivery.invitation.delivery_error || "No delivery error"}</Text>{delivery.invitation_url && <><Label htmlFor="manual-invitation">Private link to copy</Label><Input id="manual-invitation" readOnly value={delivery.invitation_url} /></>}</div>}
      {data?.invitations?.map((row: any) => <div key={row.id} className="flex flex-col gap-y-3 px-6 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><Text size="small" weight="plus">{row.email}</Text><Badge size="2xsmall">{row.status}</Badge></div>
        <div className="grid gap-3 text-ui-fg-subtle sm:grid-cols-2">
          <div><Text size="small" weight="plus">Issued by</Text><Text size="small">{row.issuer?.type === "merchant" ? "Merchant" : row.issuer?.type === "company_member" ? "Company member" : "Unknown issuer"}{row.issuer?.name && ` · ${row.issuer.name}`}{row.issuer?.email && ` · ${row.issuer.email}`}</Text></div>
          <div><Text size="small" weight="plus">Delivery</Text><Text size="small">{row.delivery_status} · attempts {row.delivery_attempts}{row.delivery_error && ` · ${row.delivery_error}`}</Text></div>
          <div><Text size="small">Created {date(row.created_at)} · Expires {date(row.expires_at)}</Text>{row.accepted_at && <Text size="small">Accepted {date(row.accepted_at)}</Text>}</div>
        </div>
        {["pending", "expired"].includes(row.status) && <div className="flex gap-x-2"><Button size="small" variant="secondary" disabled={busy || !issuanceReady} onClick={() => act(`/admin/b2b/invitations/${row.id}/retry`, {})}>Rotate link and retry</Button><Button size="small" variant="secondary" disabled={busy} onClick={() => act(`/admin/b2b/invitations/${row.id}/revoke`, {})}>Revoke</Button></div>}
      </div>)}
      {data && !data.invitations.length && <div className="px-6 py-4"><Text size="small" className="text-ui-fg-subtle">No invitations for this company.</Text></div>}
      {data && <div className="flex items-center gap-x-3 px-6 py-4"><Button variant="secondary" size="small" disabled={busy || offset === 0} onClick={() => setOffset(Math.max(0, offset - 20))}>Previous</Button><Text size="small" className="text-ui-fg-subtle">{offset + (data.invitations.length ? 1 : 0)}–{offset + data.invitations.length} of {data.count}</Text><Button variant="secondary" size="small" disabled={busy || offset + 20 >= data.count} onClick={() => setOffset(offset + 20)}>Next</Button></div>}
    </Container>
    <Container className="divide-y p-0"><div className="px-6 py-4"><Heading level="h2">Admission and invitation settings</Heading><Text size="small" className="text-ui-fg-subtle">Choose how companies join and how invitation links are delivered.</Text></div>
      <div className="flex flex-col gap-y-3 px-6 py-4">
      <Label htmlFor="registration-mode">Company registration</Label>
      <Select value={mode ?? config?.registration_mode ?? "review"} onValueChange={setMode}>
        <Select.Trigger id="registration-mode"><Select.Value /></Select.Trigger><Select.Content>
          <Select.Item value="review">Review access requests, then grant access (default)</Select.Item><Select.Item value="immediate">Immediate access to a new company</Select.Item><Select.Item value="invitation_only">Merchant invitations only</Select.Item>
        </Select.Content>
      </Select>
      <Label htmlFor="invitations-enabled">Allow new invitations and link rotation</Label><Switch id="invitations-enabled" checked={invitationsEnabled ?? config?.invitations_enabled ?? true} onCheckedChange={setInvitationsEnabled} />
      <Text size="small" className="text-ui-fg-subtle">Existing links stay valid until expiry or revocation. Registration changes preserve existing members. Approving an access request grants its contact access independently of invitation settings.</Text>
      {!issuanceReady && <Text size="small" className="text-ui-fg-subtle">New invitations and link rotation are paused. Enable invitations and configure the storefront acceptance URL to resume.</Text>}
      <Text size="small" className="text-ui-fg-subtle">Email uses the native Medusa provider and the manta-company-invitation template. Configure a provider and template before enabling notifications.</Text>
      {settings.error && <Text role="alert">{settings.error}</Text>}
      <Label htmlFor="invitation-accept-url">Storefront acceptance URL</Label><Input id="invitation-accept-url" type="url" placeholder="https://shop.example/business/invitations/accept" value={acceptUrl ?? config?.accept_url ?? ""} onChange={event => setAcceptUrl(event.target.value)} />
      <Label htmlFor="invitation-notifications">Enable configured email notifications</Label><Switch id="invitation-notifications" checked={enabled ?? config?.enabled ?? false} onCheckedChange={setEnabled} />
      </div><div className="flex items-center gap-x-3 px-6 py-4"><Button size="small" disabled={busy || !config} onClick={() => act("/admin/b2b/admission-settings", { registration_mode: mode ?? config?.registration_mode ?? "review", invitations_enabled: invitationsEnabled ?? config?.invitations_enabled ?? true, enabled: enabled ?? config?.enabled ?? false, accept_url: (acceptUrl ?? config?.accept_url ?? "").trim() || null })}>Save admission settings</Button>
      {delivery?.admission_settings && <Text size="small">Admission settings saved.</Text>}</div>
    </Container>
  </div>;
};
export default Invitations;

export const config = defineRouteConfig({ label: "Team invitations", rank: 6 });
export const handle = { breadcrumb: () => "Team invitations" };
