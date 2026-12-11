import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261211140000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`alter table "company_credit_checkout" add column if not exists "cancel_receipt_id" text null;`);
    this.addSql(`alter table "company_credit_checkout" add column if not exists "cancel_generation" integer not null default 0;`);
  }
  override async down(): Promise<void> {
    this.addSql(`do $$ begin if exists (select 1 from "company_credit_checkout" where "cancel_generation" > 0) then raise exception 'company credit cancellation history exists; reconcile before rollback'; end if; end $$;`);
    this.addSql(`alter table "company_credit_checkout" drop column if exists "cancel_receipt_id", drop column if exists "cancel_generation";`);
  }
}
