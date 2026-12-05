import { defineLink } from "@medusajs/framework/utils";
import ConsignmentModule from "../modules/consignment";
import FulfillmentModule from "@medusajs/medusa/fulfillment";
export default defineLink(
  ConsignmentModule.linkable.consignmentRequest,
  FulfillmentModule.linkable.fulfillment,
);
