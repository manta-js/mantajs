import { defineWidgetConfig } from "@medusajs/admin-sdk";
import type {
  DetailWidgetProps,
  AdminPriceList,
} from "@medusajs/framework/types";
import { CommercialAudience } from "../components/commercial-audience";
const PriceListAudience = ({ data }: DetailWidgetProps<AdminPriceList>) => {
  return <CommercialAudience kind="price-lists" id={data.id} />;
};
export default PriceListAudience;
export const config = defineWidgetConfig({
  id: "b2b-core:price-list-audience",
  zone: "price_list.details.side",
});
