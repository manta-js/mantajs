import { defineWidgetConfig } from "@medusajs/admin-sdk";
import { DraftProposal } from "../shared/public";
export default DraftProposal;
export const config = defineWidgetConfig({
  zone: "draft_order.details.before",
});
