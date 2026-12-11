import { StatusBadge } from "@medusajs/ui";
import { useTranslation } from "react-i18next";
type BuyerLifecycleCustomer = { has_account?: boolean; b2b_lifecycle?: unknown };
export const BuyerLifecycleStatus = ({ customer, invitationStatus }: { customer: BuyerLifecycleCustomer; invitationStatus?: string | null }) => {
  const { t } = useTranslation();
  const invitation = invitationStatus === "pending" ? "invited" : invitationStatus === "accepted" ? "invitation_accepted" : invitationStatus;
  const status = customer.has_account ? "account_created" : typeof customer.b2b_lifecycle === "string" ? customer.b2b_lifecycle : invitation || "not_invited";
  return <StatusBadge color={status === "account_created" ? "green" : status === "expired" || status === "revoked" ? "orange" : "grey"}>{t(`b2b.buyers.${status}`)}</StatusBadge>;
};
