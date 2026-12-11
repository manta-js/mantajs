import type { MedusaRequest } from "@medusajs/framework/http";
import { deliverCompanyInvitation } from "./admission-api";
/** Final HTTP projection; raw tokens never enter the onboarding response. */
export async function buyerOnboardingResponse(req: MedusaRequest, result: any) {
  const issued = await deliverCompanyInvitation(req, result);
  return { mode: "invited" as const, invitation: issued.invitation, invitation_url: issued.invitation_url,
    delivery: { status: issued.invitation.delivery_status, reason: issued.invitation.delivery_error || undefined } };
}
