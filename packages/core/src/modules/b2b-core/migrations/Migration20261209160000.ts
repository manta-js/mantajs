import { Migration } from "@medusajs/framework/mikro-orm/migrations";
/** Additive for installations that already applied the admission tables. */
export class Migration20261209160000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`alter table "b2b_company_invitation" add column "token_issued_at" timestamptz null; update "b2b_company_invitation" set "token_issued_at" = "created_at"; alter table "b2b_company_invitation" alter column "token_issued_at" set not null;`);
    this.addSql(`alter table "b2b_buyer" add column "revoked_at" timestamptz null;`);
    // Legacy inactive Buyers have no trustworthy revocation timestamp. Close
    // every earlier invitation authorization; the merchant must rotate a link
    // after upgrade to explicitly reauthorize access. Active Buyers keep null.
    this.addSql(`update "b2b_buyer" set "revoked_at" = statement_timestamp() where "active" = false and "revoked_at" is null;`);
    this.addSql(`alter table "b2b_admission_setting" add column "registration_mode" text not null default 'review' check (registration_mode in ('review','immediate','invitation_only')), add column "invitations_enabled" boolean not null default true;`);
  }
  override async down(): Promise<void> {
    this.addSql(`do $$ begin if exists(select 1 from b2b_buyer where revoked_at is not null) then raise exception 'Export and explicitly migrate Buyer revocation cutoffs before rollback'; end if; if exists(select 1 from b2b_admission_setting where registration_mode <> 'review' or not invitations_enabled) then raise exception 'Restore review and invitations before removing admission policy settings'; end if; end $$;`);
    this.addSql(`alter table "b2b_company_invitation" drop column "token_issued_at";`);
    this.addSql(`alter table "b2b_buyer" drop column "revoked_at";`);
    this.addSql(`alter table "b2b_admission_setting" drop column "registration_mode", drop column "invitations_enabled";`);
  }
}
