import { Migration } from "@medusajs/framework/mikro-orm/migrations";
export class Migration20261124120000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "b2b_cart_draft_preparation" ("id" text not null, "company_id" text not null, "cart_id" text not null, "actor_id" text not null, "draft_order_id" text not null, "request_hash" text not null, "mode" text check ("mode" in ('copy','transfer')) not null, "state" text check ("state" in ('prepared','creating','ready','needs_recovery')) not null, "snapshot" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "b2b_cart_draft_preparation_pkey" primary key ("id"));`,
    );
    this.addSql(
      `create unique index if not exists "IDX_b2b_cart_draft_preparation_draft_order_id_unique" on "b2b_cart_draft_preparation" ("draft_order_id") where deleted_at is null;`,
    );
    this.addSql(
      `create index if not exists "IDX_b2b_cart_draft_preparation_company_id" on "b2b_cart_draft_preparation" ("company_id") where deleted_at is null;`,
    );
    this.addSql(
      `create index if not exists "IDX_b2b_cart_draft_preparation_cart_id" on "b2b_cart_draft_preparation" ("cart_id") where deleted_at is null;`,
    );
    this.addSql(
      `create index if not exists "IDX_b2b_cart_draft_preparation_deleted_at" on "b2b_cart_draft_preparation" ("deleted_at") where deleted_at is null;`,
    );
  }
  override async down(): Promise<void> {
    this.addSql(`drop table if exists "b2b_cart_draft_preparation" cascade;`);
  }
}
