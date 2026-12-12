import { Text } from "@medusajs/ui";
import { coreLabel } from "../../../../i18n/core-labels";
import type { BuyerOnboardingReceipt } from "../../../../lib/company-onboarding";
import { InvitationReceiptView } from "./invitation-ui";
export const BuyerOnboardingReceiptView = ({ receipt }: { receipt: BuyerOnboardingReceipt }) => <>
  <Text size="small" role="status">{coreLabel("Invitation prepared")}</Text>
  <Text size="small" className="text-ui-fg-subtle">{coreLabel("The recipient must accept the invitation before gaining Company access.")}</Text>
  <InvitationReceiptView receipt={receipt} />
</>;
