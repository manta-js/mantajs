import { Migration } from "@medusajs/framework/mikro-orm/migrations";
/** Attribution is additive. Legacy renew/revoke actors were never recorded;
 * leaving them unknown avoids inventing history from the original author. */
export class Migration20261211050000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`alter table "b2b_company_invitation"
      add column "created_by_type" text null check (created_by_type in ('user','customer')),
      add column "last_issued_by" text null,
      add column "last_issued_by_type" text null check (last_issued_by_type in ('user','customer')),
      add column "revoked_by" text null,
      add column "revoked_by_type" text null check (revoked_by_type in ('user','customer')),
      add column "revoked_at" timestamptz null,
      add column "expires_in_hours" integer null check (expires_in_hours >= 1 and expires_in_hours <= 168);`);
    this.addSql(`update "b2b_company_invitation" set "expires_in_hours" = case
      when round(extract(epoch from (expires_at - token_issued_at)) / 3600) between 1 and 168
      then round(extract(epoch from (expires_at - token_issued_at)) / 3600) else 72 end;`);
  }
  override async down(): Promise<void> {
    this.addSql(`do $$ begin if exists(select 1 from b2b_company_invitation where created_by_type is not null or last_issued_by is not null or revoked_by is not null) then raise exception 'Export invitation lifecycle attribution before removing its audit columns'; end if; end $$;`);
    this.addSql(`alter table "b2b_company_invitation" drop column "created_by_type", drop column "last_issued_by", drop column "last_issued_by_type", drop column "revoked_by", drop column "revoked_by_type", drop column "revoked_at", drop column "expires_in_hours";`);
  }
}
