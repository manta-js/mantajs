import { AdmissionCompanyPicker } from "../../../../components/admission-company-picker";
import { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { Button, Container, Heading, Text, Input, Label, Textarea } from "@medusajs/ui";
import { api, useResource, date } from "../../../../lib/api";
const AdmissionReview = () => {
  const { id } = useParams();
  const { data, error, loading, refresh } = useResource(`/admin/b2b/admission-requests/${id}`);
  const settings = useResource("/admin/b2b/admission-settings");
  const [companyId, setCompanyId] = useState(""), [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false), [failure, setFailure] = useState(""), [invitation, setInvitation] = useState<any>(null);
  async function review(decision: string) {
    setBusy(true); setFailure(""); setInvitation(null);
    try {
      const result = await api(`/admin/b2b/admission-requests/${id}/${decision}`, "POST", decision === "approve" ? { ...(companyId.trim() ? { company_id: companyId.trim() } : {}) } : { reason: reason.trim() });
      setInvitation(result); refresh();
    } catch (error) { setFailure((error as Error).message); refresh(); } finally { setBusy(false); }
  }
  if (loading) return <Text>Loading admission request…</Text>;
  if (error || !data?.admission_request) return <Text role="alert">{error || "Request unavailable"}</Text>;
  const issuanceReady = !!settings.data?.admission_settings?.invitations_enabled && !!settings.data?.admission_settings?.accept_url;
  const row = data.admission_request, payload = row.payload, address = payload.billing_address;
  return <Container className="flex flex-col gap-y-4">
    <Link to="/b2b/admission-requests">Admission requests</Link>
    <Heading level="h1">{payload.legal_name}</Heading>
    <Text>Status: {row.status} · requested {date(row.created_at)}{row.reviewed_at ? ` · reviewed ${date(row.reviewed_at)}` : ""}</Text>
    <Text>VAT: {payload.vat_number || "Not supplied"} · country: {payload.country_code} · currency: {payload.currency_code}</Text>
    <Text>{payload.contact.first_name} {payload.contact.last_name} · {payload.contact.email} · {payload.contact.phone || "No phone"}</Text>
    <Text>{address.address_1} {address.address_2 || ""} · {address.postal_code} {address.city} · {address.country_code}</Text>
    {row.company_id && <Link to={`/b2b/companies/${row.company_id}`}>View admitted company</Link>}
    {row.reason && <Text>Decision: {row.reason}</Text>}
    {row.status === "pending" && <>
      <Label htmlFor="existing-company">Existing company (optional)</Label>
      <AdmissionCompanyPicker id="existing-company" value={companyId} onChange={setCompanyId} />
      <Text>Leave empty to create the company. Select an existing company only after checking its legal identity. Approval prepares an invitation and gives no Buyer access yet.</Text>
      <Button disabled={busy || !issuanceReady} onClick={() => review("approve")}>Approve and prepare invitation</Button>
      {!issuanceReady && <Text>Approval is paused. Enable invitations and configure the acceptance URL in <Link to="/b2b/invitations">Invitations</Link>. This request remains pending; rejection is still available.</Text>}
      <Label htmlFor="admission-reason">Reason for rejection (visible to the requester)</Label>
      <Textarea id="admission-reason" value={reason} onChange={event => setReason(event.target.value)} maxLength={2000} />
      <Button variant="secondary" disabled={busy || !reason.trim()} onClick={() => review("reject")}>Reject request</Button>
    </>}
    {settings.error && <Text role="alert">{settings.error}</Text>}
    {failure && <Text role="alert">{failure}</Text>}
    {invitation?.invitation && <>
      <Text>Invitation prepared. Delivery: {invitation.invitation.delivery_status}. {invitation.invitation.delivery_error || ""}</Text>
      {invitation.invitation_url ? <><Label htmlFor="invitation-link">Copy this private invitation link</Label><Input id="invitation-link" readOnly value={invitation.invitation_url} /></> : <Text>Configure the acceptance URL in Invitations, then retry delivery. Nothing was sent.</Text>}
      <Link to={`/b2b/invitations?company_id=${invitation.invitation.company_id}`}>Manage invitations</Link>
    </>}
  </Container>;
};
export default AdmissionReview;

export const handle = { breadcrumb: () => "Review admission" };
