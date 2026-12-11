import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { assertSalesCompany } from "../sales-scope";
import { buyerNoticeDeliveries } from "./buyer-notifications";
/** Real Customer identities associated by membership or an invitation to THIS
 * Company. Unbound invitation emails stay in Invitations, never fake Buyers. */
export async function companyBuyerDirectory(scope: MedusaContainer, companyId: string, search: string, limit: number, offset: number) {
  await assertSalesCompany(scope, companyId);
  const database = scope.resolve(ContainerRegistrationKeys.PG_CONNECTION);
  const from = `from customer c
    left join lateral (select id, active from b2b_buyer where company_id = ? and customer_id = c.id and deleted_at is null order by active desc, created_at desc, id desc limit 1) membership on true
    left join lateral (select id, status, expires_at, delivery_status from b2b_company_invitation
      where company_id = ? and deleted_at is null and (
        (lower(trim(email)) = lower(trim(c.email)) and (status <> 'accepted' or accepted_customer_id = c.id))
        or (status = 'accepted' and accepted_customer_id = c.id))
      order by coalesce(token_issued_at, created_at) desc, id desc limit 1) invitation on true
    where c.deleted_at is null and (membership.id is not null or invitation.id is not null)
    ${search ? "and (c.email ilike ? or c.first_name ilike ? or c.last_name ilike ?)" : ""}`;
  const bindings = [companyId, companyId, ...(search ? Array(3).fill(`%${search}%`) : [])];
  const { rows: counts } = await database.raw(`select count(*) as count ${from}`, bindings);
  const { rows } = await database.raw(`select c.id as customer_id, c.email, c.first_name, c.last_name, c.has_account, c.created_at,
    membership.id as buyer_id, coalesce(membership.active, false) as active,
    invitation.id as invitation_id, case when invitation.status = 'pending' and invitation.expires_at <= now() then 'expired' else invitation.status end as invitation_status,
    invitation.delivery_status ${from} order by c.created_at asc, c.id asc limit ? offset ?`, [...bindings, limit, offset]);
  const notices = await buyerNoticeDeliveries(scope, rows.map((row: any) => row.buyer_id).filter(Boolean));
  return { buyers: rows.map((row: any) => ({
    id: row.buyer_id ?? row.customer_id, buyer_id: row.buyer_id, customer_id: row.customer_id, company_id: companyId, active: row.active,
    buyer_notice: notices.get(row.buyer_id) ?? null,
    invitation_id: row.invitation_id, invitation_status: row.invitation_status, delivery_status: row.delivery_status,
    customer: { id: row.customer_id, email: row.email, first_name: row.first_name, last_name: row.last_name, has_account: row.has_account, created_at: row.created_at },
  })), count: Number(counts[0]?.count ?? 0), limit, offset };
}
