import { defineLink } from "@medusajs/framework/utils";
import ConsignmentModule from "../modules/consignment";
import ExternalModule from "@medusajs/medusa/stock-location";
export default defineLink(
  {
    linkable: ConsignmentModule.linkable.consignmentStockCount.id,
    field: "stock_location_id",
  },
  { linkable: ExternalModule.linkable.stockLocation, alias: "stock_location" },
  { readOnly: true },
);
