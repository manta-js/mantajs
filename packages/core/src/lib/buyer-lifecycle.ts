import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { raw } from "@medusajs/framework/mikro-orm/core";
import { salesCompanySql } from "../sales-scope";

export const buyerLifecycleStatuses = ["not_invited", "invited", "account_created", "expired", "revoked", "invitation_accepted"] as const;
/** One expression for projection and filtering: latest real invitation among active,
 * visible memberships only. Account creation is exclusively native has_account. */
export function buyerLifecycleSql(scope: MedusaContainer, alias: string) {
  const portfolio = salesCompanySql(scope, "membership.company_id");
  return {
    sql: `case when ${alias}.has_account then 'account_created' else coalesce((
      select case when invitation.status = 'pending' and invitation.expires_at <= now() then 'expired'
        when invitation.status = 'pending' then 'invited'
        when invitation.status = 'accepted' then 'invitation_accepted'
        else invitation.status end
      from b2b_company_invitation invitation
      join b2b_buyer membership on membership.company_id = invitation.company_id
        and membership.customer_id = ${alias}.id and membership.active = true and membership.deleted_at is null
      join b2b_company company on company.id = membership.company_id and company.deleted_at is null
      where invitation.deleted_at is null
        and ((lower(trim(invitation.email)) = lower(trim(${alias}.email)) and
          (invitation.status <> 'accepted' or invitation.accepted_customer_id = ${alias}.id))
          or (invitation.status = 'accepted' and invitation.accepted_customer_id = ${alias}.id))
        ${portfolio ? `and (${portfolio.sql})` : ""}
      order by coalesce(invitation.token_issued_at, invitation.created_at) desc, invitation.id desc limit 1
    ), 'not_invited') end`,
    bindings: portfolio?.bindings ?? [],
  };
}
export function buyerLifecycleFilter(scope: MedusaContainer, status?: string) {
  if (!status) return {};
  const descriptor = buyerLifecycleSql(scope, "buyer_customer");
  const predicate = raw(alias => `(${descriptor.sql.replaceAll("buyer_customer.", `${alias}.`)}) = ?`, [...descriptor.bindings, status]);
  return { [predicate.toString()]: [] };
}
export async function withBuyerLifecycle<T extends { id: string }>(scope: MedusaContainer, customers: T[]) {
  if (!customers.length) return customers.map(customer => ({ ...customer, b2b_lifecycle: "not_invited" }));
  const descriptor = buyerLifecycleSql(scope, "customer");
  const { rows } = await scope.resolve(ContainerRegistrationKeys.PG_CONNECTION).raw(
    `select customer.id, ${descriptor.sql} as status from customer where customer.id = any(?::text[]) and customer.deleted_at is null`,
    [...descriptor.bindings, customers.map(customer => customer.id)] as any[],
  );
  const byId = new Map(rows.map((row: any) => [row.id, row.status]));
  return customers.map(customer => ({ ...customer, b2b_lifecycle: byId.get(customer.id) ?? "not_invited" }));
}
