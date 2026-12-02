import { defineWidgetConfig } from "@medusajs/admin-sdk";
import type {
  DetailWidgetProps,
  AdminPromotion,
} from "@medusajs/framework/types";
import { CommercialAudience } from "../components/commercial-audience";
const PromotionAudience = ({ data }: DetailWidgetProps<AdminPromotion>) => {
  return <CommercialAudience kind="promotions" id={data.id} />;
};
export default PromotionAudience;
export const config = defineWidgetConfig({
  id: "b2b-core:promotion-audience",
  zone: "promotion.details",
});
