import { defineLink } from "@medusajs/framework/utils";
import ConsignmentModule from "../modules/consignment";
import OrderModule from "@medusajs/medusa/order";
export default defineLink(
  ConsignmentModule.linkable.consignmentSalesReport,
  OrderModule.linkable.order,
);
