import { Migration } from "@medusajs/framework/mikro-orm/migrations";
/** Close legacy email credentials without selecting or merging a Customer.
 * Cutoffs and all existing historical timestamps remain unchanged. */
export class Migration20261211170000 extends Migration {
  override isTransactional(): boolean { return true; }
  override async up(): Promise<void> {
    this.addSql(`do $$ begin
      -- Core may migrate first on a fresh install. There is no historical work
      -- in an empty Core; a missing native table with cutoffs is unsafe.
      if to_regclass('customer') is null then
        if exists (select 1 from b2b_buyer where revoked_at is not null) then
          raise exception 'Restore the native Customer table before migrating revoked invitation credentials';
        end if;
        return;
      end if;
      with revoked_credentials as (
      select buyer.company_id, lower(trim(customer.email)) as email,
        max(buyer.revoked_at) as cutoff
      from b2b_buyer buyer join customer on customer.id = buyer.customer_id
      where buyer.revoked_at is not null and customer.email is not null
      group by buyer.company_id, lower(trim(customer.email))
    )
    update b2b_company_invitation invitation
      set status = 'revoked', revoked_at = revoked_credentials.cutoff,
        revoked_by = null, revoked_by_type = null
      from revoked_credentials
      where invitation.company_id = revoked_credentials.company_id
        and lower(trim(invitation.email)) = revoked_credentials.email
        and invitation.token_issued_at <= revoked_credentials.cutoff
        and invitation.status = 'pending' and invitation.deleted_at is null;
    end $$;`);
  }
  override async down(): Promise<void> {
    // Deliberately irreversible: rolling back code must not resurrect secrets.
  }
}
