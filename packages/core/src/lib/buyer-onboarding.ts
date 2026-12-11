import type { MedusaRequest } from "@medusajs/framework/http";
import { deliverCompanyInvitation } from "./admission-api";
import { grantedBuyerNotice } from "./buyer-notifications";
/** Final HTTP projection; raw tokens never enter the onboarding response. */
export async function buyerOnboardingResponse(req: MedusaRequest, result: any) {
  if (result.mode === "granted") return {
    mode: "granted" as const, buyer: result.buyer, customer: result.customer, already_active: result.already_active,
    delivery: result.notice_email_available ? await grantedBuyerNotice(req.scope, result.buyer.id, result.already_active) : { status: "not_sent" as const, reason: "recipient_email_missing" },
  };
  const issued = await deliverCompanyInvitation(req, result);
  return { mode: "invited" as const, invitation: issued.invitation, invitation_url: issued.invitation_url,
    delivery: { status: issued.invitation.delivery_status, reason: issued.invitation.delivery_error || undefined } };
}
