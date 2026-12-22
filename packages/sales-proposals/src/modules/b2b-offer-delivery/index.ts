import { Module } from "@medusajs/framework/utils";
import OfferDeliveryService from "./service";
export const OFFER_DELIVERY_MODULE = "b2b_offer_delivery";
export default Module(OFFER_DELIVERY_MODULE, { service: OfferDeliveryService });
