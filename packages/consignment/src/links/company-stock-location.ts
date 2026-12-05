import { defineLink } from "@medusajs/framework/utils";
import CoreModule from "@mantajs/core/modules/b2b-core";
import StockLocationModule from "@medusajs/medusa/stock-location";

export default defineLink(
  { linkable: CoreModule.linkable.b2bCompany, alias: "company" },
  { linkable: StockLocationModule.linkable.stockLocation, isList: true },
  {
    database: {
      table: "consignment_company_stock_location",
      extraColumns: {
        is_consignment: { type: "boolean", defaultValue: "false" },
      },
    },
  },
);
