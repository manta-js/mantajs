import { defineLink } from "@medusajs/framework/utils";
import ConsignmentModule from "../modules/consignment";
import ExternalModule from "@medusajs/medusa/user";
export default defineLink(
  {
    linkable: ConsignmentModule.linkable.consignmentSalesReport.id,
    field: "declarant_id",
  },
  { linkable: ExternalModule.linkable.user, alias: "declarant" },
  { readOnly: true },
);
