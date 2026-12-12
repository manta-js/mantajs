import type { AuthenticatedMedusaRequest } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import type SalesRepresentativeService from "../modules/sales-representative/service";
export const service = (req: AuthenticatedMedusaRequest) => req.scope.resolve<SalesRepresentativeService>("sales_representative");
export const merchant = (req: AuthenticatedMedusaRequest) => {
  if (req.auth_context?.actor_type !== "user" || !req.auth_context.actor_id)
    throw new MedusaError(MedusaError.Types.UNAUTHORIZED,"Native Admin user required");
  return req.auth_context.actor_id;
};
export async function company(req: AuthenticatedMedusaRequest) {
  merchant(req);
  // Use Core's public service, never infer company access from portfolio selection.
  await req.scope.resolve<any>("b2b_core").retrieveCompany(req.params.company_id);
  return req.params.company_id;
}
export function assignmentBody(value: unknown): {user_id:string|null} {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== 1 || !("user_id" in value) ||
    (value.user_id !== null && (typeof value.user_id !== "string" || !value.user_id.trim() || value.user_id.length > 300)))
    throw new MedusaError(MedusaError.Types.INVALID_DATA,"Use { user_id: native Admin user ID or null }");
  return {user_id:value.user_id as string|null};
}
