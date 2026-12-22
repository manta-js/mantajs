import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { normalizeStorePath } from "@mantajs/core/lib/policy";

const privilegedWorkflows = new Set([
  "manta-generate-published-offer-document",
  "manta-generate-published-offer-document-file",
]);
/** Dedicated routes derive the actor and Company; the generic runner cannot. */
export function guardOfferDocumentWorkflow(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
) {
  const id = normalizeStorePath(req.originalUrl).split("/")[3]?.toLowerCase();
  if (id && privilegedWorkflows.has(id))
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Use the dedicated company offer documents API for this workflow",
    );
  next();
}
