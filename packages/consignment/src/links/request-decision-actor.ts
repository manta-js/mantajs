import { defineLink } from "@medusajs/framework/utils";
import ConsignmentModule from "../modules/consignment";
import ExternalModule from "@medusajs/medusa/user";
export default defineLink(
  {
    linkable: ConsignmentModule.linkable.consignmentRequest.id,
    field: "decision_actor_id",
  },
  { linkable: ExternalModule.linkable.user, alias: "decision_actor" },
  { readOnly: true },
);
