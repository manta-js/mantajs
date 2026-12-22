import { ProposalOrderPlacement } from "../shared/components/order-placement";
import { defineWidgetConfig } from "@medusajs/admin-sdk";
import {registerOrderActivityProvider, registerNativeDraftFooterAction, registerCartDraftAction} from "@mantajs/core/admin-draft-host";
import { usePermissions } from "@medusajs/dashboard/hooks";
import { DraftProposal } from "../shared/public";
import { PrepareCartDraft } from "../shared/components/cart-transfer";
import { useResource } from "../shared/lib/api";
import { loadTransferAttempt } from "../shared/lib/cart-transfer";

registerOrderActivityProvider(ProposalOrderPlacement);
registerNativeDraftFooterAction(DraftProposal);
registerCartDraftAction(function CartAction({ companyId, cartId, state }) {
  const {hasPermission}=usePermissions();
  const allowed=hasPermission("order:create") && hasPermission("order:update") && hasPermission("order:read");
  const options=useResource(allowed ? "/admin/b2b/settings/sales-proposals" : null);
  if (!allowed || !options.data?.sales_proposals?.merchant_cart) return null;
  if(state==="held"){
    try {
      if(!loadTransferAttempt(sessionStorage,companyId,cartId)) return null;
    } catch { return null; }
  }
  return <PrepareCartDraft companyId={companyId} cartId={cartId}/>;
});
const DraftProposalRegistration = () => null;
export default DraftProposalRegistration;
export const config = defineWidgetConfig({ zone: "draft_order.details.before" });
