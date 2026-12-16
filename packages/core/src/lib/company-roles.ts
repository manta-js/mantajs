import { MedusaError } from "@medusajs/framework/utils";
export const COMPANY_ROLES = ["admin", "member"] as const;
export type CompanyRole = typeof COMPANY_ROLES[number];
export function companyRole(value: unknown): CompanyRole {
  if (value === "admin" || value === "member") return value;
  throw new MedusaError(MedusaError.Types.INVALID_DATA,"Unknown Company role");
}
/** Presets apply only to an active Buyer of the selected, active Company.
 * "member" is the persisted and wire value of the Member preset. */
export const CORE_CAPABILITIES = Object.freeze([
  "company.read", "company.manage", "catalog.read", "addresses.read", "addresses.manage",
  "members.read", "members.manage", "invitations.manage", "carts.prepare",
  "orders.read", "orders.place", "orders.after_sales", "orders.bypass_approval",
] as const);
export type CompanyCapability = (typeof CORE_CAPABILITIES)[number];

// The same identifiers are used in storage, API requests and responses.
// Adding a Core capability grants it to Admin only until explicitly reviewed.
const PRESETS: Readonly<Record<CompanyRole, readonly CompanyCapability[]>> = Object.freeze({
  admin: CORE_CAPABILITIES,
  member: Object.freeze([
    "company.read", "catalog.read", "addresses.read", "addresses.manage",
    "members.read", "carts.prepare", "orders.read", "orders.place", "orders.after_sales",
  ] as const),
});
const NONE = Object.freeze([]);

export function companyCapabilities(role: CompanyRole | null | undefined): readonly CompanyCapability[] {
  return typeof role === "string" && Object.prototype.hasOwnProperty.call(PRESETS, role)
    ? PRESETS[role] : NONE;
}

export function hasCompanyCapability(role: CompanyRole, capability: CompanyCapability): boolean {
  return companyCapabilities(role).includes(capability);
}

export function assertCompanyCapability(role: CompanyRole, capability: CompanyCapability): void {
  if (!hasCompanyCapability(role, capability)) {
    throw new MedusaError(MedusaError.Types.FORBIDDEN, "Company Admin access required");
  }
}

export function assertRoleAssignment(actorRole: CompanyRole, targetRole: CompanyRole): void {
  assertCompanyCapability(actorRole, "members.manage");
  companyRole(targetRole);
}
export function assertCompanyAdministrator(role: CompanyRole): void {
  assertCompanyCapability(role, "members.manage");
}
export function assertNotLastAdministrator(previous: CompanyRole, next: CompanyRole, activeAdministrators: number): void {
  if (previous === "admin" && next !== "admin" && activeAdministrators < 2)
    throw new MedusaError(MedusaError.Types.CONFLICT,"Keep at least one active Company Admin");
}
/** An installed approval policy must explicitly authorize the Member.
 * Absence of a policy adds no restriction to the active membership. */
export async function assertRolePlacement(role: CompanyRole, authorize?: () => Promise<boolean>): Promise<void> {
  assertCompanyCapability(role, "orders.place");
  if (hasCompanyCapability(role, "orders.bypass_approval")) return;
  if (authorize && await authorize() !== true)
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED,"Member purchase requires approval");
}
