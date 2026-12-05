import { defineLink } from "@medusajs/framework/utils";
import ConsignmentModule from "../modules/consignment";
import ExternalModule from "@medusajs/medusa/product";

export default defineLink(
  {
    linkable: ConsignmentModule.linkable.consignmentSalesReportLine.id,
    field: "variant_id",
  },
  { linkable: ExternalModule.linkable.productVariant, alias: "variant" },
  { readOnly: true },
);
