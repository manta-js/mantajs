import {
  authorize,
  type AuthenticatedMedusaRequest,
  type MedusaRequest,
  type MedusaResponse,
  type MedusaNextFunction,
  type MiddlewareFunction,
} from "@medusajs/framework/http";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import { MedusaModule } from "@medusajs/framework/modules-sdk";

function requireMerchant(
  req: MedusaRequest,
): asserts req is AuthenticatedMedusaRequest {
  if (
    !("auth_context" in req) ||
    !req.auth_context ||
    typeof req.auth_context !== "object" ||
    !("actor_type" in req.auth_context) ||
    req.auth_context.actor_type !== "user" ||
    !("actor_id" in req.auth_context) ||
    typeof req.auth_context.actor_id !== "string" ||
    !req.auth_context.actor_id
  ) {
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      "Merchant authentication required",
    );
  }
}

/** Shared assertion preserves both runtime policy and native authenticated typing. */
function requireGlobalMerchantContext(
  req: MedusaRequest,
): asserts req is AuthenticatedMedusaRequest {
  requireMerchant(req);
  if (MedusaModule.isInstalled(Modules.RBAC) && req.rbac_context?.scope != null)
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Global B2B Admin APIs require an unscoped RBAC context",
    );
}

/** Global policy for all B2B merchant routes, including native mirrors.
 * Resource permissions remain the responsibility of native route policies. */
export const requireGlobalAdminContext: MiddlewareFunction = (
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
) => {
  requireGlobalMerchantContext(req);
  return next();
};

/** Global merchant APIs: preserve native policies and refuse delegated scoped grants. */
export function authorizeAdmin(
  policies: Parameters<typeof authorize>[0],
): MiddlewareFunction {
  const guard = authorize(policies);
  const middleware: MiddlewareFunction = async (
    req: MedusaRequest,
    res: MedusaResponse,
    next: MedusaNextFunction,
  ) => {
    requireGlobalMerchantContext(req);
    await guard(req, res, next);
  };
  return Object.assign(middleware, { policies: guard.policies });
}
