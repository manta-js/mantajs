import type { MedusaRequest } from "@medusajs/framework/http";
import { Modules } from "@medusajs/framework/utils";
import { publicInvitation } from "./admission-policy";

type Profile = { id: string; email?: string | null; first_name?: string | null; last_name?: string | null };
type Issuer = { type: "merchant" | "company_member" | "unknown"; name: string | null; email: string | null };
const unknownIssuer = (): Issuer => ({ type: "unknown", name: null, email: null });
const profile = (type: Issuer["type"], row: Profile): Issuer => ({
  type, name: [row.first_name, row.last_name].filter(Boolean).join(" ").trim() || null, email: row.email || null,
});

/** Merchant-only attribution. The legacy actor column stores no actor type;
 * resolve native identities rather than inferring a type from ID prefixes.
 * Deleted, foreign and ambiguous identities remain explicitly unknown.
 * Queries are bounded by the current invitation page, not Company team size.
 */
export async function merchantInvitationList(req: MedusaRequest, svc: any, rows: any[]) {
  const ids = [...new Set<string>(rows.map(row => row.created_by).filter((id): id is string => typeof id === "string" && !!id))];
  if (!ids.length) return rows.map(row => ({ ...publicInvitation(row), issuer: unknownIssuer() }));
  const select: (keyof Profile)[] = ["id", "email", "first_name", "last_name"];
  const [users, buyers] = await Promise.all([
    req.scope.resolve(Modules.USER).listUsers({ id: ids }, { take: ids.length, select }),
    svc.listBuyers({ company_id: req.params.company_id, customer_id: ids }, { take: ids.length, select: ["customer_id"] }),
  ]);
  // Retained inactive Buyers still identify historical issuers; this grants no access.
  const memberIds = [...new Set<string>(buyers.map((buyer: { customer_id: string }) => buyer.customer_id))];
  const customers = memberIds.length ? await req.scope.resolve(Modules.CUSTOMER).listCustomers(
    { id: memberIds }, { take: memberIds.length, select },
  ) : [];
  const usersById = new Map(users.map(user => [user.id, user]));
  const customersById = new Map(customers.map(customer => [customer.id, customer]));
  return rows.map(row => {
    const user = usersById.get(row.created_by), customer = customersById.get(row.created_by);
    const issuer = user && !customer ? profile("merchant", user)
      : customer && !user ? profile("company_member", customer) : unknownIssuer();
    return { ...publicInvitation(row), issuer };
  });
}
