import { ErrorState } from "../../../../components/table";
import { coreLabel, useCoreLocale } from "../../../../i18n/core-labels";
import { PermissionGuard, usePermissions } from "@medusajs/dashboard/hooks";
import { AdmissionCompanyPicker } from "../../../../components/admission-company-picker";
import { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { StatusBadge, Button, Container, Heading, Text, Label, Skeleton, Textarea, usePrompt } from "@medusajs/ui";
import { SectionRow } from "@medusajs/dashboard/components";
import { api, useResource, date } from "../../../../lib/api";
const AdmissionReview = () => {
  useCoreLocale();
  const { hasPermission } = usePermissions();
  const canUpdate = hasPermission("b2b_company:update");
  const prompt = usePrompt();
  const { id } = useParams();
  const { data, error, loading, refresh } = useResource(`/admin/b2b/admission-requests/${id}`);
  const [companyId, setCompanyId] = useState(""), [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false), [failure, setFailure] = useState(""), [approval, setApproval] = useState<any>(null);
  async function review(decision: string) {
    if (busy || !canUpdate || !(await prompt({ title: coreLabel(decision === "approve" ? "Grant company access?" : "Reject access request?"), description: decision === "approve" ? coreLabel("The applicant will immediately become an active buyer of the selected or newly created company.") : coreLabel("The applicant will see the rejection reason."), confirmText: coreLabel(decision === "approve" ? "Grant access" : "Reject"), cancelText: coreLabel("Cancel") }))) return;
    setBusy(true); setFailure(""); setApproval(null);
    try {
      const result = await api(`/admin/b2b/admission-requests/${id}/${decision}`, "POST", decision === "approve" ? { ...(companyId.trim() ? { company_id: companyId.trim() } : {}) } : { reason: reason.trim() });
      setApproval(result); refresh();
    } catch (error) { setFailure((error as Error).message); refresh(); } finally { setBusy(false); }
  }
  if (loading) return <Skeleton className="h-40 w-full" />;
  if (error || !data?.admission_request) return <ErrorState message={error || coreLabel("Request unavailable")} retry={refresh} />;
  const row = data.admission_request, payload = row.payload, address = payload.billing_address;
  return <Container className="divide-y p-0">
    <div className="px-6 py-4"><div className="flex items-center justify-between gap-4"><Heading level="h1">{payload.legal_name}</Heading><StatusBadge color={row.status === "approved" ? "green" : row.status === "pending" ? "orange" : "red"}>{coreLabel(row.status === "approved" ? "Approved" : row.status === "pending" ? "Pending" : "Rejected")}</StatusBadge></div><Text size="small" className="text-ui-fg-subtle">{coreLabel("Company access request")}</Text></div>
    <SectionRow title={coreLabel("Applicant")} value={[payload.contact.first_name, payload.contact.last_name].map(value => value?.trim()).filter(Boolean).join(" ") || coreLabel("Unnamed applicant")} />
    <SectionRow title={coreLabel("Email")} value={payload.contact.email} />
    <SectionRow title={coreLabel("Phone")} value={payload.contact.phone || "—"} />
    <SectionRow title={coreLabel("VAT number")} value={payload.vat_number || coreLabel("Not supplied")} />
    <SectionRow title={coreLabel("Country")} value={payload.country_code.toUpperCase()} />
    <SectionRow title={coreLabel("Currency")} value={payload.currency_code.toUpperCase()} />
    <SectionRow title={coreLabel("Billing address")} value={[address.address_1, address.address_2, [address.postal_code, address.city].filter(Boolean).join(" "), address.country_code?.toUpperCase()].filter(Boolean).join(", ")} />
    <SectionRow title={coreLabel("Requested")} value={date(row.created_at)} />
    {row.reviewed_at && <SectionRow title={coreLabel("Reviewed")} value={date(row.reviewed_at)} />}
    {row.company_id && <SectionRow title={coreLabel("Company")} value={<Link className="text-ui-fg-interactive" to={`/b2b/companies/${row.company_id}`}>{payload.legal_name}</Link>} />}
    {row.reason && <SectionRow title={coreLabel("Decision")} value={row.reason} />}
    {row.status === "pending" && canUpdate && <div className="flex flex-col gap-y-4 px-6 py-4">
      <Label htmlFor="existing-company">{coreLabel("Existing company (optional)")}</Label>
      <AdmissionCompanyPicker disabled={busy} id="existing-company" value={companyId} onChange={setCompanyId} />
      <Text size="small" className="text-ui-fg-subtle">{coreLabel("Leave empty to create the company. Select an existing company only after checking its legal identity. Approval gives the applicant access as an active buyer.")}</Text>
      <div><Button size="small" disabled={busy} onClick={() => review("approve")}>{coreLabel("Approve and grant access")}</Button></div>
      <Label htmlFor="admission-reason">{coreLabel("Reason for rejection (visible to the requester)")}</Label>
      <Textarea id="admission-reason" disabled={busy} value={reason} onChange={event => setReason(event.target.value)} maxLength={2000} />
      <div><Button size="small" variant="secondary" disabled={busy || !reason.trim()} onClick={() => review("reject")}>{coreLabel("Reject request")}</Button></div>
    </div>}
    {failure && <div className="px-6 py-4"><Text role="alert" className="text-ui-fg-error">{failure}</Text></div>}
    {approval?.buyer && <div className="flex flex-col gap-y-3 px-6 py-4">
      <Text role="status">{coreLabel("Access granted. The applicant can now open the company workspace.")}</Text>
      <Link to={`/b2b/companies/${approval.company.id}`}>{coreLabel("View company and buyers")}</Link>
    </div>}
  </Container>;
};
const GuardedPage = () => <PermissionGuard permission="b2b_company:read"><AdmissionReview /></PermissionGuard>;
export default GuardedPage;

export const handle = { breadcrumb: () => coreLabel("Review access request") };
