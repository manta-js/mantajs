import { StatusBadge, Text } from "@medusajs/ui";
import { coreLabel } from "../../../../i18n/core-labels";
import type { BuyerOnboardingReceipt } from "../../../../lib/company-onboarding";
import { InvitationReceiptView } from "./invitation-ui";
const reasons: Record<string, string> = {
  email_provider_not_configured: "Email notifications are not configured.",
  notification_provider_failed: "The email notification could not be sent.",
  notification_status_unavailable: "The email notification status is not available.",
  notification_not_recorded: "No email notification has been recorded yet.",
  recipient_email_missing: "This customer has no email address for notifications.",
};
export const BuyerOnboardingReceiptView = ({ receipt }: { receipt: BuyerOnboardingReceipt }) => {
  if (receipt.mode === "invited") return <><Text size="small" role="status">{coreLabel("Invitation prepared")}</Text><InvitationReceiptView receipt={receipt} /></>;
  const status = receipt.delivery.status;
  const labels = { pending: "Pending", sent: "Sent", not_sent: "Not sent", failed: "Failed", unknown: "Unknown" };
  return <div className="flex flex-col gap-y-4">
    <Text size="small" role="status" weight="plus">{coreLabel(receipt.already_active ? "This customer already has access." : "Company access added.")}</Text>
    <div className="flex items-center justify-between gap-4"><Text size="small" className="text-ui-fg-subtle">{coreLabel("Email notification")}</Text><StatusBadge color={status === "sent" ? "green" : status === "failed" ? "red" : "grey"}>{coreLabel(labels[status])}</StatusBadge></div>
    {receipt.delivery.reason && reasons[receipt.delivery.reason] && <Text size="small" className="text-ui-fg-subtle">{coreLabel(reasons[receipt.delivery.reason])}</Text>}
    {receipt.already_active && <Text size="small" className="text-ui-fg-subtle">{coreLabel("No duplicate notification was sent.")}</Text>}
  </div>;
};
