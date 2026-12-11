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
