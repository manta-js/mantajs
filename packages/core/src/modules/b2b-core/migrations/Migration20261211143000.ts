import { Migration } from "@medusajs/framework/mikro-orm/migrations";
/** Additive prospective audit. No synthetic backfill of unknown historical actors. */
export class Migration20261211143000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`create table "b2b_cart_activity" (
      "id" text primary key, "cart_id" text not null, "company_id" text not null,
      "action" text not null, "actor_type" text not null check(actor_type in ('customer','user','system')),
      "actor_id" text null, "occurred_at" timestamptz not null, "details" jsonb null,
      "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null);`);
    this.addSql(`create index "IDX_b2b_cart_activity_cart_id" on "b2b_cart_activity" ("cart_id") where deleted_at is null;`);
    this.addSql(`create index "IDX_b2b_cart_activity_company_id" on "b2b_cart_activity" ("company_id") where deleted_at is null;`);
    this.addSql(`create index "IDX_b2b_cart_activity_cart_occurred" on "b2b_cart_activity" ("cart_id", "occurred_at") where deleted_at is null;`);
  }
  override async down(): Promise<void> {
    this.addSql(`do $$ begin if exists(select 1 from b2b_cart_activity) then raise exception 'Export Cart action history before removing its audit table'; end if; end $$;`);
    this.addSql(`drop table "b2b_cart_activity";`);
  }
}
