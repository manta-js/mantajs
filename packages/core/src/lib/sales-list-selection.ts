import { asValue } from "@medusajs/framework/awilix";
import type { MiddlewareFunction, MedusaRequest, MedusaResponse, MedusaNextFunction } from "@medusajs/framework/http";
import type { IUserModuleService } from "@medusajs/framework/types";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import { SALES_SCOPE_KEY, salesCapability, type SalesRequestScope } from "../sales-scope";
import { assertGlobalAdminContext } from "./authorize-admin";

function value(input: unknown, name: string): string | undefined {
  if (input === undefined) return undefined;
  if (typeof input !== "string")
    throw new MedusaError(MedusaError.Types.INVALID_DATA, `Invalid sales tracking filter ${name}`);
  return input;
}

/** An explicit list or GET export selection only. It grants no permissions and is never
 * installed on detail, mutation or Store routes. The existing native policies
 * remain authoritative, including when no tracking filter is selected. */
export const selectSalesList: MiddlewareFunction = async (req: MedusaRequest, _res: MedusaResponse, next: MedusaNextFunction) => {
  const query = req.query ?? {};
  const portfolio = value(query.portfolio, "portfolio");
  const representative = value(query.sales_representative_id, "sales_representative_id");
  const unassigned = value(query.unassigned, "unassigned");
  if (portfolio !== undefined && portfolio !== "mine" && portfolio !== "all")
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invalid sales tracking portfolio");
  if (representative !== undefined && !/^[a-zA-Z0-9_-]{1,255}$/.test(representative))
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invalid sales representative filter");
  if (unassigned !== undefined && unassigned !== "true" && unassigned !== "false")
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invalid unassigned sales tracking filter");

  const choices = Number(portfolio === "mine") + Number(representative !== undefined) + Number(unassigned === "true");
  if (choices > 1)
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Choose one sales tracking selection");
  // Default/all are ordinary native lists, also when the optional plugin is absent.
  if (!choices) return next();
  assertGlobalAdminContext(req);
  if (!salesCapability(req.scope))
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Sales tracking is not installed");
  const actorId = req.auth_context.actor_id;
  let actor: Awaited<ReturnType<IUserModuleService["retrieveUser"]>>;
  try {
    actor = await req.scope.resolve<IUserModuleService>(Modules.USER).retrieveUser(actorId);
  } catch {
    throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "A current native Admin User is required for sales tracking");
  }
  if (!actor || actor.id !== actorId || actor.deleted_at)
    throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "A current native Admin User is required for sales tracking");

  const selection: SalesRequestScope = {
    actor_id: actorId,
    restricted: false,
    ...(unassigned === "true"
      ? { unassigned: true }
      : { user_ids: [representative ?? actorId] }),
  };
  // Medusa gives each request its own scope. Never write this selection to a
  // module singleton or parent scope, and never require a separate sales profile.
  req.scope.register(SALES_SCOPE_KEY, asValue(Object.freeze(selection)));
  return next();
};

export const salesListSelectionRoutes = [{
  matcher: /^\/admin\/b2b\/(?:companies|orders(?:\/export)?)\/?$/i,
  method: ["GET" as const],
  middlewares: [selectSalesList],
}];
