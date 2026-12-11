import { AdmissionCompanyPicker } from "../../../../components/admission-company-picker";
import { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { Button, Container, Heading, Text, Label, Textarea } from "@medusajs/ui";
import { api, useResource, date } from "../../../../lib/api";
const AdmissionReview = () => {
  const { id } = useParams();
  const { data, error, loading, refresh } = useResource(`/admin/b2b/admission-requests/${id}`);
  const [companyId, setCompanyId] = useState(""), [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false), [failure, setFailure] = useState(""), [approval, setApproval] = useState<any>(null);
  async function review(decision: string) {
    setBusy(true); setFailure(""); setApproval(null);
    try {
      const result = await api(`/admin/b2b/admission-requests/${id}/${decision}`, "POST", decision === "approve" ? { ...(companyId.trim() ? { company_id: companyId.trim() } : {}) } : { reason: reason.trim() });
      setApproval(result); refresh();
    } catch (error) { setFailure((error as Error).message); refresh(); } finally { setBusy(false); }
  }
  if (loading) return <Text>Loading access request…</Text>;
  if (error || !data?.admission_request) return <Text role="alert">{error || "Request unavailable"}</Text>;
  const row = data.admission_request, payload = row.payload, address = payload.billing_address;
  return <Container className="flex flex-col gap-y-4">
    <Link to="/b2b/admission-requests">Access requests</Link>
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
      <Text>Leave empty to create the company. Select an existing company only after checking its legal identity. Approval gives the applicant access as an active buyer.</Text>
      <Button disabled={busy} onClick={() => review("approve")}>Approve and grant access</Button>
      <Label htmlFor="admission-reason">Reason for rejection (visible to the requester)</Label>
      <Textarea id="admission-reason" value={reason} onChange={event => setReason(event.target.value)} maxLength={2000} />
      <Button variant="secondary" disabled={busy || !reason.trim()} onClick={() => review("reject")}>Reject request</Button>
    </>}
    {failure && <Text role="alert">{failure}</Text>}
    {approval?.buyer && <>
      <Text role="status">Access granted. The applicant can now open the company workspace.</Text>
      <Link to={`/b2b/companies/${approval.company.id}`}>View company and buyers</Link>
    </>}
  </Container>;
};
export default AdmissionReview;

export const handle = { breadcrumb: () => "Review access request" };
