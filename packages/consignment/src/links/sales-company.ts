import { defineLink } from "@medusajs/framework/utils";
import ConsignmentModule from "../modules/consignment";
import ExternalModule from "@mantajs/core/modules/b2b-core";
export default defineLink(
  {
    linkable: ConsignmentModule.linkable.consignmentSalesReport.id,
    field: "company_id",
  },
  { linkable: ExternalModule.linkable.b2bCompany, alias: "company" },
  { readOnly: true },
);
