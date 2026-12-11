import { AdmissionCompanyPicker } from "../../../../components/admission-company-picker";
import { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { Badge, Button, Container, Heading, Text, Label, Skeleton, Textarea } from "@medusajs/ui";
import { SectionRow } from "@medusajs/dashboard/components";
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
  if (loading) return <Skeleton className="h-40 w-full" />;
  if (error || !data?.admission_request) return <Text role="alert">{error || "Request unavailable"}</Text>;
  const row = data.admission_request, payload = row.payload, address = payload.billing_address;
  return <Container className="divide-y p-0">
    <div className="px-6 py-4"><div className="flex items-center justify-between gap-4"><Heading level="h1">{payload.legal_name}</Heading><Badge size="2xsmall">{row.status}</Badge></div><Text size="small" className="text-ui-fg-subtle">Company access request</Text></div>
    <SectionRow title="Applicant" value={[payload.contact.first_name, payload.contact.last_name].filter(Boolean).join(" ") || payload.contact.email} />
    <SectionRow title="Email" value={payload.contact.email} />
    <SectionRow title="Phone" value={payload.contact.phone || "—"} />
    <SectionRow title="VAT number" value={payload.vat_number || "Not supplied"} />
    <SectionRow title="Country" value={payload.country_code.toUpperCase()} />
    <SectionRow title="Currency" value={payload.currency_code.toUpperCase()} />
    <SectionRow title="Billing address" value={[address.address_1, address.address_2, [address.postal_code, address.city].filter(Boolean).join(" "), address.country_code?.toUpperCase()].filter(Boolean).join(", ")} />
    <SectionRow title="Requested" value={date(row.created_at)} />
    {row.reviewed_at && <SectionRow title="Reviewed" value={date(row.reviewed_at)} />}
    {row.company_id && <SectionRow title="Company" value={<Link className="text-ui-fg-interactive" to={`/b2b/companies/${row.company_id}`}>{payload.legal_name}</Link>} />}
    {row.reason && <SectionRow title="Decision" value={row.reason} />}
    {row.status === "pending" && <div className="flex flex-col gap-y-4 px-6 py-4">
      <Label htmlFor="existing-company">Existing company (optional)</Label>
      <AdmissionCompanyPicker disabled={busy} id="existing-company" value={companyId} onChange={setCompanyId} />
      <Text size="small" className="text-ui-fg-subtle">Leave empty to create the company. Select an existing company only after checking its legal identity. Approval gives the applicant access as an active buyer.</Text>
      <div><Button size="small" disabled={busy} onClick={() => review("approve")}>Approve and grant access</Button></div>
      <Label htmlFor="admission-reason">Reason for rejection (visible to the requester)</Label>
      <Textarea id="admission-reason" value={reason} onChange={event => setReason(event.target.value)} maxLength={2000} />
      <div><Button size="small" variant="secondary" disabled={busy || !reason.trim()} onClick={() => review("reject")}>Reject request</Button></div>
    </div>}
    {failure && <div className="px-6 py-4"><Text role="alert">{failure}</Text></div>}
    {approval?.buyer && <div className="flex flex-col gap-y-3 px-6 py-4">
      <Text role="status">Access granted. The applicant can now open the company workspace.</Text>
      <Link to={`/b2b/companies/${approval.company.id}`}>View company and buyers</Link>
    </div>}
  </Container>;
};
export default AdmissionReview;

export const handle = { breadcrumb: () => "Review access request" };
