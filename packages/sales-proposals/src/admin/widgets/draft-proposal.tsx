import { defineWidgetConfig } from "@medusajs/admin-sdk";
import { registerNativeDraftHeaderAction } from "@mantajs/core/admin-draft-host";
import { DraftProposal } from "../shared/public";

// Register the native header action independently of saved widget visibility.
registerNativeDraftHeaderAction(DraftProposal);
const DraftProposalRegistration = () => null;
export default DraftProposalRegistration;
export const config = defineWidgetConfig({ zone: "draft_order.details.before" });
