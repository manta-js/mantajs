import { defineRouteConfig } from "@medusajs/admin-sdk";
import WeightShippingPage from "../../weight-shipping/page";

export default WeightShippingPage;
export const config = defineRouteConfig({ label: "Weight shipping" });
