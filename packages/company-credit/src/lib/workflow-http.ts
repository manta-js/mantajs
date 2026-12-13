import type { MedusaRequest, MedusaResponse, MedusaNextFunction } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";

const trustedInputWorkflows: ReadonlySet<string> = new Set([
  "company-credit-open-account",
  "company-credit-update-account",
  "company-credit-manual-transaction",
  "company-credit-select-cart",
  "company-credit-remove-cart",
]);

/** Only dedicated HTTP routes derive these workflows' actor and account input.
 * Exact IDs preserve custom merchant workflows; backend workflow(container).run()
 * does not pass through this HTTP middleware and remains available. */
export function guardCompanyCreditWorkflowMutation(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
) {
  // Match Core's URL contract: split before decoding, retaining encoded slashes
  // within the workflow ID rather than turning a custom ID into a trusted one.
  const segment = req.originalUrl.split("?")[0].split("/")[3];
  let id: string | undefined;
  try {
    id = segment ? decodeURIComponent(segment).toLowerCase() : undefined;
  } catch {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invalid URL encoding");
  }
  if (id && trustedInputWorkflows.has(id))
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Use the dedicated Company Credit API for this workflow",
    );
  next();
}
