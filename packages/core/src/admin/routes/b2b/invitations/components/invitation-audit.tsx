import type { ReactNode } from "react";
import { Copy, Heading, Text } from "@medusajs/ui";
import { Link } from "react-router-dom";
import { InvitationActorCell, InvitationStatusCell, InvitationTimestamp } from "../../../../components/invitation-cells";
import { coreLabel } from "../../../../i18n/core-labels";
import type { Row } from "../../../../lib/api";
import { deliveryMessage, InvitationDelivery } from "./invitation-ui";

const AuditRow = ({ label, children }: { label: string; children: ReactNode }) => <div className="grid grid-cols-2 items-start gap-4 py-3"><Text size="small" className="text-ui-fg-subtle">{coreLabel(label)}</Text><div className="txt-small min-w-0 text-ui-fg-base">{children || "—"}</div></div>;
export function InvitationAudit({ invitation }: { invitation: Row }) {
  return <div className="flex flex-col gap-y-6">
    <section><Heading level="h2" className="txt-compact-small-plus">{coreLabel("Invitation")}</Heading><div className="divide-y">
      <AuditRow label="Email"><div className="flex items-center justify-between gap-x-2"><Text size="small" className="break-all">{invitation.email}</Text><Copy content={invitation.email} aria-label={coreLabel("Copy email")} /></div></AuditRow>
      <AuditRow label="Company"><Link className="text-ui-fg-subtle transition-fg hover:text-ui-fg-base" to={`/b2b/companies/${encodeURIComponent(invitation.company_id)}`}>{invitation.company?.name || coreLabel("Unavailable company")}</Link></AuditRow>
      <AuditRow label="Status"><InvitationStatusCell status={invitation.status} badge /></AuditRow>
      <AuditRow label="Created"><InvitationTimestamp value={invitation.created_at} /></AuditRow>
      <AuditRow label="Expires"><InvitationTimestamp value={invitation.expires_at} /></AuditRow>
      <AuditRow label="Link lifetime">{invitation.expires_in_hours != null ? coreLabel("{{count}} hours", { count: invitation.expires_in_hours }) : "—"}</AuditRow>
      <AuditRow label="Accepted"><InvitationTimestamp value={invitation.accepted_at} /></AuditRow>
    </div></section>
    <section><Heading level="h2" className="txt-compact-small-plus">{coreLabel("Email delivery")}</Heading><div className="divide-y">
      <AuditRow label="Status"><InvitationDelivery status={invitation.delivery_status} /></AuditRow>
      <AuditRow label="Attempts">{String(invitation.delivery_attempts ?? 0)}</AuditRow>
      <AuditRow label="Delivery issue">{deliveryMessage(invitation.delivery_error) || "—"}</AuditRow>
    </div></section>
    <section><Heading level="h2" className="txt-compact-small-plus">{coreLabel("Activity")}</Heading><div className="divide-y">
      <AuditRow label="Created by"><InvitationActorCell actor={invitation.issuer} at={invitation.created_at} /></AuditRow>
      <AuditRow label="Last issued"><InvitationActorCell actor={invitation.last_issuer} at={invitation.token_issued_at} /></AuditRow>
      <AuditRow label="Revoked by">{invitation.status === "revoked" || invitation.revoked_at ? <InvitationActorCell actor={invitation.revoker} at={invitation.revoked_at} /> : "—"}</AuditRow>
    </div></section>
  </div>;
}
