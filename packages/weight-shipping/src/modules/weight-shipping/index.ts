import { Module } from "@medusajs/framework/utils";
import WeightShippingService from "./service";
export const WEIGHT_SHIPPING = "weight_shipping";
export default Module(WEIGHT_SHIPPING, { service: WeightShippingService });
