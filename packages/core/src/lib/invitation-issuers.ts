import type { MedusaRequest } from "@medusajs/framework/http";
import { Modules } from "@medusajs/framework/utils";
import { publicInvitation } from "./admission-policy";

type Profile = { id: string; email?: string | null; first_name?: string | null; last_name?: string | null };
type Issuer = { type: "merchant" | "company_member" | "unknown"; name: string | null; email: string | null };
const unknownIssuer = (): Issuer => ({ type: "unknown", name: null, email: null });
const profile = (type: Issuer["type"], row: Profile): Issuer => ({
  type, name: [row.first_name, row.last_name].filter(Boolean).join(" ").trim() || null, email: row.email || null,
});

/** Merchant-only attribution. The initial legacy actor has no actor type;
 * native identity resolution keeps ambiguous, foreign or deleted actors unknown.
 * Every lookup is bounded by the current page and never grants Company access.
 * Missing legacy last-issuer/revocation data is intentionally not fabricated.
 */
export async function merchantInvitationList(req: MedusaRequest, svc: any, rows: any[]) {
  const ids = [...new Set<string>(rows.flatMap(row => [row.created_by, row.last_issued_by, row.revoked_by]).filter((id): id is string => typeof id === "string" && !!id))];
  if (!ids.length) return rows.map(row => ({ ...publicInvitation(row), issuer: unknownIssuer(), last_issuer: unknownIssuer(), revoker: unknownIssuer() }));
  const select: (keyof Profile)[] = ["id", "email", "first_name", "last_name"];
  const [users, buyers] = await Promise.all([
    req.scope.resolve(Modules.USER).listUsers({ id: ids }, { take: ids.length, select }),
    svc.listBuyers({ company_id: req.params.company_id, customer_id: ids }, { take: ids.length, select: ["customer_id"] }),
  ]);
  // Retained inactive Buyers identify historical issuers without restoring rights.
  const memberIds = [...new Set<string>(buyers.map((buyer: { customer_id: string }) => buyer.customer_id))];
  const customers = memberIds.length ? await req.scope.resolve(Modules.CUSTOMER).listCustomers(
    { id: memberIds }, { take: memberIds.length, select },
  ) : [];
  const usersById = new Map<string, Profile>(users.map((user: Profile) => [user.id, user]));
  const customersById = new Map<string, Profile>(customers.map((customer: Profile) => [customer.id, customer]));
  const resolve = (id: string | null | undefined, type: string | null | undefined): Issuer => {
    if (!id) return unknownIssuer();
    const user = usersById.get(id), customer = customersById.get(id);
    if (type === "user") return user ? profile("merchant", user) : unknownIssuer();
    if (type === "customer") return customer ? profile("company_member", customer) : unknownIssuer();
    return user && !customer ? profile("merchant", user)
      : customer && !user ? profile("company_member", customer) : unknownIssuer();
  };
  return rows.map(row => ({
    ...publicInvitation(row),
    issuer: resolve(row.created_by, row.created_by_type),
    last_issuer: resolve(row.last_issued_by, row.last_issued_by_type),
    revoker: resolve(row.revoked_by, row.revoked_by_type),
  }));
}
