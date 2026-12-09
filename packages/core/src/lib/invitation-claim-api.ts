import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { body } from "./admin";
import { tokenHash } from "./admission-policy";
import { claimCompanyInvitationWorkflow } from "../workflows/claim-company-invitation";
export async function claimCompanyInvitation(req: MedusaRequest, res: MedusaResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  const auth = (req as any).auth_context;
  if (auth?.actor_type !== "customer" || !auth.auth_identity_id || auth.actor_id)
    throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "Authenticate a new native Customer identity before claiming an invitation; existing accounts must sign in");
  const { token } = body(z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }).strict(), req);
  const { result } = await claimCompanyInvitationWorkflow(req.scope).run({ input: { token_hash: tokenHash(token), auth_identity_id: auth.auth_identity_id, auth_provider: (auth as any).auth_provider ?? "" } });
  return res.json(result);
}
