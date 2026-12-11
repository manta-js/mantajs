type CompanyPredicate = { sql: string; bindings: readonly unknown[] };
/** Directory classification is a persisted association, not current access.
 * Revoked memberships/invitations remain Company history. An email-only invite
 * never creates a Customer identity. All identifiers here are internal aliases. */
export function companyCustomerRelation(alias: string, company?: (column: string) => CompanyPredicate) {
  const buyer = company?.("association_buyer.company_id");
  const invitation = company?.("association_invitation.company_id");
  return {
    sql: `(exists (select 1 from b2b_buyer association_buyer where association_buyer.customer_id = ${alias}.id and association_buyer.deleted_at is null${buyer ? ` and (${buyer.sql})` : ""})
      or exists (select 1 from b2b_company_invitation association_invitation where association_invitation.deleted_at is null and
        (association_invitation.accepted_customer_id = ${alias}.id or (association_invitation.status <> 'accepted' and ${alias}.has_account = true and lower(trim(association_invitation.email)) = lower(trim(${alias}.email))))${invitation ? ` and (${invitation.sql})` : ""}))`,
    bindings: [...(buyer?.bindings ?? []), ...(invitation?.bindings ?? [])],
  };
}
