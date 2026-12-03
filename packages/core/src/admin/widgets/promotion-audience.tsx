import { defineWidgetConfig } from "@medusajs/admin-sdk";
import type {
  DetailWidgetProps,
  AdminPromotion,
} from "@medusajs/framework/types";
import { useLocation } from "react-router-dom";
import { CommercialAudience } from "../components/commercial-audience";
const PromotionAudience = ({ data }: DetailWidgetProps<AdminPromotion>) => {
  const { pathname } = useLocation();
  if (!pathname.includes("/b2b/promotions/")) return null;
  return <CommercialAudience kind="promotions" id={data.id} />;
};
export default PromotionAudience;
export const config = defineWidgetConfig({
  id: "b2b-core:promotion-audience",
  zone: "promotion.details",
});
