import { MedusaError } from "@medusajs/framework/utils";
export const COMPANY_ROLES = ["admin", "employee"] as const;
export type CompanyRole = typeof COMPANY_ROLES[number];
/** Missing legacy role has the same Admin semantics as the migration default. */
export function companyRole(value: unknown): CompanyRole {
  if (value === undefined || value === null) return "admin";
  if (value === "admin" || value === "employee") return value;
  throw new MedusaError(MedusaError.Types.INVALID_DATA,"Unknown Company role");
}
export function assertRoleAssignment(actorRole: CompanyRole, targetRole: CompanyRole): void {
  if (actorRole === "employee" && targetRole === "admin")
    throw new MedusaError(MedusaError.Types.FORBIDDEN,"Only a Company Admin can assign Admin access");
}
export function assertCompanyAdministrator(role: CompanyRole): void {
  if (role !== "admin") throw new MedusaError(MedusaError.Types.FORBIDDEN,"Company Admin access required");
}
export function assertNotLastAdministrator(previous: CompanyRole, next: CompanyRole, activeAdministrators: number): void {
  if (previous === "admin" && next !== "admin" && activeAdministrators < 2)
    throw new MedusaError(MedusaError.Types.CONFLICT,"Keep at least one active Company Admin");
}
/** An Employee can place an order only through an explicit authorization provider.
 * Do not interpret truthy objects, missing callbacks, or an inactive plugin as grants. */
export async function assertRolePlacement(role: CompanyRole, authorize?: () => Promise<boolean>): Promise<void> {
  if (role === "admin") return;
  if (!authorize || await authorize() !== true)
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED,"Employee purchase requires approval");
}
