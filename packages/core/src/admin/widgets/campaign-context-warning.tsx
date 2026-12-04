import { defineWidgetConfig } from "@medusajs/admin-sdk";
import { Container, Text } from "@medusajs/ui";
import type { AdminCampaign, DetailWidgetProps } from "@medusajs/framework/types";
const CampaignContextWarning = ({ data }: DetailWidgetProps<AdminCampaign>) => {
  const warning = (data as AdminCampaign & { manta_context_warning?: string }).manta_context_warning;
  return warning ? <Container><Text size="small" role="status">{warning}</Text></Container> : null;
};
export default CampaignContextWarning;
export const config = defineWidgetConfig({ id: "b2b-core:campaign-context-warning", zone: "campaign.details" });
