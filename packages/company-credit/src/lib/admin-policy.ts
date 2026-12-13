import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { authorizeAdmin } from "@mantajs/core/lib/authorize-admin";

/** Handlers keep the global User and native resource policy boundary even if
 * an upstream middleware matcher is missed or a handler is invoked directly. */
export async function assertCompanyCreditAdminAccess(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
  operation: "read" | "create" | "update",
  resource: "company_credit_account" | "store" = "company_credit_account",
): Promise<void> {
  await authorizeAdmin([{ resource, operation }])(req, res, (error?: unknown) => {
    if (error) throw error;
  });
}
