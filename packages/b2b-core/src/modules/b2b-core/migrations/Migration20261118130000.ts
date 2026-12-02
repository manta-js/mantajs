import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261118130000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "b2b_order_placement" ("id" text not null, "company_id" text not null, "customer_id" text null, "cart_id" text null, "origin" text check ("origin" in ('store', 'admin', 'import', 'system')) not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "b2b_order_placement_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_b2b_order_placement_company_id" ON "b2b_order_placement" ("company_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `create index if not exists "IDX_b2b_order_placement_deleted_at" on "b2b_order_placement" ("deleted_at") where deleted_at is null;`,
    );
  }
  override async down(): Promise<void> {
    this.addSql(`drop table if exists "b2b_order_placement" cascade;`);
  }
}
