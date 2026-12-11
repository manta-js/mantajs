import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { normalizeInvitationEmail } from "./admission-policy";

/** Read-only delivery/access context for this Company's displayed Buyer page.
 * Email invitations remain unbound until acceptance; an accepted invitation
 * belonging to another Customer must never become this Customer's status. */
export async function buyerInvitationStatuses(scope: MedusaContainer, companyId: string, customers: { id: string; email?: string | null }[]) {
  const statuses = new Map<string, string>();
  if (!customers.length) return statuses;
  const ids = customers.map(customer => customer.id);
  const emails = customers.map(customer => customer.email ? normalizeInvitationEmail(customer.email) : "");
  const { rows } = await scope.resolve(ContainerRegistrationKeys.PG_CONNECTION).raw(`
    select target.customer_id, invitation.status, invitation.expires_at
    from unnest(?::text[], ?::text[]) as target(customer_id, email)
    join customer on customer.id = target.customer_id and customer.deleted_at is null
    join lateral (
      select status, expires_at from b2b_company_invitation
      where company_id = ? and deleted_at is null and (
        (customer.has_account = true and status <> 'accepted' and email = target.email)
        or (status = 'accepted' and accepted_customer_id = target.customer_id)
      )
      order by coalesce(token_issued_at, created_at) desc, id desc limit 1
    ) invitation on true
  `, [ids, emails, companyId]);
  for (const row of rows)
    statuses.set(row.customer_id, row.status === "pending" && new Date(row.expires_at).getTime() <= Date.now() ? "expired" : row.status);
  return statuses;
}
