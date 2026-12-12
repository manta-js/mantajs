import type { MedusaRequest } from "@medusajs/framework/http";
import { Modules } from "@medusajs/framework/utils";
import { publicInvitation } from "./admission-policy";

type Profile = { id: string; email?: string | null; first_name?: string | null; last_name?: string | null };
type Issuer = { type: "merchant" | "company_member" | "unknown"; name: string | null; email: string | null; first_name?: string | null; last_name?: string | null };
const unknownIssuer = (structured = false): Issuer => ({ type: "unknown", name: null, email: null, ...(structured ? { first_name: null, last_name: null } : {}) });
const profile = (type: Issuer["type"], row: Profile, structured = false): Issuer => ({
  type, name: [row.first_name, row.last_name].filter(Boolean).join(" ").trim() || null, email: row.email || null,
  ...(structured ? { first_name: row.first_name || null, last_name: row.last_name || null } : {}),
});

/** Merchant-only attribution. The initial legacy actor has no actor type;
 * native identity resolution keeps ambiguous, foreign or deleted actors unknown.
 * Every lookup is bounded by the current page and never grants Company access.
 * Missing legacy last-issuer/revocation data is intentionally not fabricated.
 */
export async function merchantInvitationList(req: MedusaRequest, svc: any, rows: any[], global = false) {
  const ids = [...new Set<string>(rows.flatMap(row => [row.created_by, row.last_issued_by, row.revoked_by]).filter((id): id is string => typeof id === "string" && !!id))];
  if (!ids.length) return rows.map(row => ({ ...publicInvitation(row), issuer: unknownIssuer(global), last_issuer: unknownIssuer(global), revoker: unknownIssuer(global) }));
  const select: (keyof Profile)[] = ["id", "email", "first_name", "last_name"];
  const pairs = [...new Map(rows.flatMap(row => [row.created_by, row.last_issued_by, row.revoked_by]
    .filter((id): id is string => typeof id === "string" && !!id)
    .map(id => [JSON.stringify([row.company_id, id]), { company_id: row.company_id, customer_id: id }] as const))).values()];
  const [users, buyers] = await Promise.all([
    req.scope.resolve(Modules.USER).listUsers({ id: ids }, { take: ids.length, select }),
    svc.listBuyers(global ? { $or: pairs } : { company_id: req.params.company_id, customer_id: ids },
      { take: global ? pairs.length : ids.length, select: global ? ["company_id", "customer_id"] : ["customer_id"] }),
  ]);
  // Retained inactive Buyers identify historical issuers without restoring rights.
  const memberIds = [...new Set<string>(buyers.map((buyer: { customer_id: string }) => buyer.customer_id))];
  const customers = memberIds.length ? await req.scope.resolve(Modules.CUSTOMER).listCustomers(
    { id: memberIds }, { take: memberIds.length, select },
  ) : [];
  const usersById = new Map<string, Profile>(users.map((user: Profile) => [user.id, user]));
  const customersById = new Map<string, Profile>(customers.map((customer: Profile) => [customer.id, customer]));
  const memberships = new Set(buyers.map((buyer: { company_id: string; customer_id: string }) => JSON.stringify([buyer.company_id, buyer.customer_id])));
  const resolve = (companyId: string, id: string | null | undefined, type: string | null | undefined): Issuer => {
    if (!id) return unknownIssuer(global);
    const user = usersById.get(id), customer = !global || memberships.has(JSON.stringify([companyId, id])) ? customersById.get(id) : undefined;
    if (type === "user") return user ? profile("merchant", user, global) : unknownIssuer(global);
    if (type === "customer") return customer ? profile("company_member", customer, global) : unknownIssuer(global);
    return user && !customer ? profile("merchant", user, global)
      : customer && !user ? profile("company_member", customer, global) : unknownIssuer(global);
  };
  return rows.map(row => ({
    ...publicInvitation(row),
    issuer: resolve(row.company_id, row.created_by, row.created_by_type),
    last_issuer: resolve(row.company_id, row.last_issued_by, row.last_issued_by_type),
    revoker: resolve(row.company_id, row.revoked_by, row.revoked_by_type),
  }));
}
