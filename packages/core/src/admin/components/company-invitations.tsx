import { useRef, useEffect } from "react";
import { Button, Container, Heading } from "@medusajs/ui";
import { useNavigate, useSearchParams } from "react-router-dom";
import { NativeInvitationTable } from "../commerce/screens";
import { InvitationActorCell, InvitationRecipientCell, InvitationStatusCell, invitationStatusLabels } from "./invitation-cells";
import { CompanyInvitationDelivery } from "./company-buyer-access";
import { ErrorState } from "./table";
import { BuyerInviteAction } from "./buyer-invite";
import { coreLabel } from "../i18n/core-labels";
import { useResource, query, date } from "../lib/api";
/** Same native Invitation table, fixed to this Company; URL state is independent
 * of the neighbouring Buyer and address tables. Includes unbound email invites. */
export function CompanyInvitations({ companyId, revision, onRefresh }: { companyId: string; revision: number; onRefresh?: () => void }) {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const prefix = "company_invitations";
  const active = Object.fromEntries(["q", "status", "order"].flatMap(key => params.get(`${prefix}_${key}`) ? [[key, params.get(`${prefix}_${key}`)!]] : []));
  const rawOffset = Number(params.get(`${prefix}_offset`) || 0);
  const offset = Number.isSafeInteger(rawOffset) && rawOffset >= 0 ? rawOffset : 0;
  const resource = useResource(`/admin/b2b/invitations?${query({ company_id: companyId, ...active, limit: 20, offset })}`, revision);
  const previous = useRef<{ companyId: string; data: typeof resource.data } | null>(null);
  useEffect(() => { if (resource.data) previous.current = { companyId, data: resource.data }; }, [companyId, resource.data]);
  const result = resource.data ?? (previous.current?.companyId === companyId ? previous.current.data : null);
  const detailPath = (row: { id: string }) => `/b2b/invitations/${encodeURIComponent(row.id)}?${new URLSearchParams({ company_id: companyId, return_to: `/b2b/companies/${encodeURIComponent(companyId)}` })}`;
  return <Container className="divide-y p-0">
    <div className="flex items-center justify-between px-6 py-4"><Heading level="h2">{coreLabel("Invitations")}</Heading><BuyerInviteAction companyId={companyId} onRefresh={() => { resource.refresh(); onRefresh?.(); }} /></div>
    {resource.error ? <ErrorState message={resource.error} retry={resource.refresh} /> : <NativeInvitationTable
      prefix={prefix} rows={result?.invitations ?? []} count={result?.count ?? 0} loading={resource.loading && !result}
      queryObject={active} navigateTo={detailPath}
      emptyMessage={coreLabel("Invitations sent by merchants or company members will appear here.")}
      filters={[{ key: "status", label: coreLabel("Status"), type: "select", multiple: false, options: Object.entries(invitationStatusLabels).map(([value,label])=>({value,label:coreLabel(label)})) }]}
      columns={[
        { id: "email", header: coreLabel("Email"), render: row => <InvitationRecipientCell email={row.email} /> },
        { id: "status", header: coreLabel("Invitation"), render: row => <InvitationStatusCell status={row.status} /> },
        { id: "delivery", header: coreLabel("Email delivery"), render: row => <CompanyInvitationDelivery status={row.delivery_status} /> },
        { id: "issuer", header: coreLabel("Sent by"), render: row => <InvitationActorCell actor={row.issuer} compact /> },
        { id: "created_at", header: coreLabel("Created"), render: row => date(row.created_at) },
        { id: "actions", header: "", render: row => <Button size="small" variant="transparent" onClick={event => { event.stopPropagation(); navigate(detailPath(row)); }}>{coreLabel("View details")}</Button> },
      ]}
    />}
  </Container>;
}
