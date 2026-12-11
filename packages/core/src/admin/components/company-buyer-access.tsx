import { StatusBadge } from "@medusajs/ui";
import { useTranslation } from "react-i18next";
import { InvitationStatusCell } from "./invitation-cells";
import { coreLabel } from "../i18n/core-labels";
export function CompanyBuyerAccess({ active, hasMembership }: { active: boolean; hasMembership: boolean }) {
  const { t } = useTranslation();
  return <StatusBadge className="whitespace-nowrap" color={active ? "green" : "grey"}>{t(active ? "b2b.buyers.active" : hasMembership ? "b2b.buyers.revokedAccess" : "b2b.buyers.pendingAccess")}</StatusBadge>;
}
export function CompanyInvitationStatus({ status }: { status?: string | null }) {
  const { t } = useTranslation();
  return status ? <InvitationStatusCell status={status} /> : <StatusBadge className="whitespace-nowrap" color="grey">{t("b2b.buyers.not_invited")}</StatusBadge>;
}
export function CompanyInvitationDelivery({ status }: { status?: string | null }) {
  if (!status) return <>—</>;
  const label = status === "sent" ? "Sent" : status === "failed" ? "Failed" : status === "pending" ? "Pending" : "Not sent";
  return <StatusBadge className="whitespace-nowrap" color={status === "sent" ? "green" : status === "failed" ? "red" : "grey"}>{coreLabel(label)}</StatusBadge>;
}

/** Grant notices and invitation delivery are separate messages. Historical
 * memberships without a native notification record keep the invitation cell. */
export function CompanyBuyerDelivery({ invitationStatus, notice }: { invitationStatus?: string | null; notice?: { status?: string } | null }) {
  if (!notice?.status || notice.status === "unknown") return <CompanyInvitationDelivery status={invitationStatus} />;
  return <div className="flex flex-col gap-y-1">
    <div className="flex items-center gap-x-2 whitespace-nowrap"><span className="text-ui-fg-subtle">{coreLabel("Access email")}</span><CompanyInvitationDelivery status={notice.status} /></div>
    {invitationStatus && <div className="flex items-center gap-x-2 whitespace-nowrap"><span className="text-ui-fg-subtle">{coreLabel("Invitation")}</span><CompanyInvitationDelivery status={invitationStatus} /></div>}
  </div>;
}
