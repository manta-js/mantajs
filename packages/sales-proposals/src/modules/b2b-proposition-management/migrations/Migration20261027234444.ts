import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261027234444 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "b2b_proposition" drop constraint if exists "b2b_proposition_draft_order_id_unique";`,
    );
    this.addSql(
      `create table if not exists "b2b_proposition" ("id" text not null, "company_id" text not null, "customer_id" text not null, "draft_order_id" text not null, "status" text check ("status" in ('draft', 'published', 'changes_requested', 'confirmed', 'withdrawn')) not null default 'draft', "revision" integer not null default 1, "published_snapshot" jsonb null, "change_request" text null, "order_id" text null, "payment_code" text null, "confirmed_by" text null, "confirmed_at" timestamptz null, "history" jsonb not null default '[]', "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "b2b_proposition_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_b2b_proposition_company_id" ON "b2b_proposition" ("company_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_b2b_proposition_customer_id" ON "b2b_proposition" ("customer_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_b2b_proposition_draft_order_id_unique" ON "b2b_proposition" ("draft_order_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_b2b_proposition_deleted_at" ON "b2b_proposition" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "b2b_proposition" cascade;`);
  }
}
