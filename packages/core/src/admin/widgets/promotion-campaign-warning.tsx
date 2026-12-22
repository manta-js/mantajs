import { useTranslation } from "react-i18next";
import { defineWidgetConfig } from "@medusajs/admin-sdk";
import { Container, Text, Button } from "@medusajs/ui";
import { Link, useLocation } from "react-router-dom";
import type { AdminPromotion, DetailWidgetProps } from "@medusajs/framework/types";
const PromotionCampaignWarning = ({ data }: DetailWidgetProps<AdminPromotion>) => {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const warning = (data.campaign as { manta_context_warning?: string } | null)?.manta_context_warning;
  return warning && !pathname.includes("/b2b/promotions/") ? <Container className="flex flex-col gap-y-4">
    <Text size="small" role="status">{warning}</Text>
    <Button size="small" variant="secondary" asChild><Link to={`/b2b/promotions/${data.id}/add-to-campaign`}>{t("b2b.reviewCampaign")}</Link></Button>
  </Container> : null;
};
export default PromotionCampaignWarning;
export const config = defineWidgetConfig({ id: "b2b-core:promotion-campaign-warning", zone: "promotion.details" });
