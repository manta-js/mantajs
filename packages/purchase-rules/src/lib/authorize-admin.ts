import {
  authorize,
  type AuthenticatedMedusaRequest,
  type MiddlewareFunction,
  type MedusaRequest,
  type MedusaResponse,
  type MedusaNextFunction,
} from "@medusajs/framework/http";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import { MedusaModule } from "@medusajs/framework/modules-sdk";
import { requirePurchaseRulesActor } from "./runtime";

/** Resolve only context produced by native authentication, never body actor fields. */
export async function resolvePurchaseRulesAdminActor(req: MedusaRequest) {
  const auth = (req as AuthenticatedMedusaRequest).auth_context;
  if (!auth?.actor_id || !["user", "api-key"].includes(auth.actor_type))
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      "Authentication required",
    );
  return requirePurchaseRulesActor(req.scope, {
    actor_id: auth.actor_id,
    actor_type: auth.actor_type as "user" | "api-key",
  });
}

/** Must follow native authenticate("user", ["session", "bearer", "api-key"]).
 * A key remains an api-key actor when delegated to native RBAC; never its creator User. */
export function authorizePurchaseRulesAdmin(
  policies: Parameters<typeof authorize>[0],
): MiddlewareFunction {
  const guard = authorize(policies);
  const middleware: MiddlewareFunction = async (
    req: MedusaRequest,
    res: MedusaResponse,
    next: MedusaNextFunction,
  ) => {
    await resolvePurchaseRulesAdminActor(req);
    const authenticatedReq = req as AuthenticatedMedusaRequest;
    if (
      MedusaModule.isInstalled(Modules.RBAC) &&
      authenticatedReq.rbac_context?.scope != null
    )
      throw new MedusaError(
        MedusaError.Types.FORBIDDEN,
        "Global purchase policy APIs require an unscoped RBAC context",
      );
    await guard(authenticatedReq, res, next);
  };
  return Object.assign(middleware, { policies: guard.policies });
}
