import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { normalizeStorePath } from "@mantajs/core/lib/policy";

const privilegedWorkflows = new Set([
  "set-purchase-minimum",
  "evaluate-purchase-minimum",
]);
/** Dedicated routes derive the actor and Company; the generic runner cannot. */
export function guardPurchaseRulesWorkflow(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
) {
  const id = normalizeStorePath(req.originalUrl).split("/")[3]?.toLowerCase();
  if (id && privilegedWorkflows.has(id))
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Use the dedicated purchase rules API for this workflow",
    );
  next();
}
