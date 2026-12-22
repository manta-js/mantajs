import { Migration } from "@medusajs/framework/mikro-orm/migrations";
export class Migration20261028110000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table "b2b_proposition" add column if not exists "origin" text not null default 'merchant', add column if not exists "source_cart_id" text null, add column if not exists "expires_at" timestamptz null;`,
    );
    this.addSql(
      `alter table "b2b_proposition" drop constraint if exists "b2b_proposition_status_check";`,
    );
    this.addSql(
      `alter table "b2b_proposition" add constraint "b2b_proposition_status_check" check ("status" in ('draft','requested','published','changes_requested','confirmed','withdrawn','customer_rejected','merchant_rejected'));`,
    );
    this.addSql(
      `create table if not exists "b2b_quote_settings" ("id" text primary key, "merchant_initiated" boolean not null default true, "customer_initiated" boolean not null default false, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null);`,
    );
    this.addSql(
      `create table if not exists "b2b_quote_message" ("id" text primary key, "quote_id" text not null, "author_id" text not null, "author_type" text not null check ("author_type" in ('merchant','customer')), "revision" integer not null, "text" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null);`,
    );
    this.addSql(
      `create index if not exists "IDX_b2b_quote_message_quote_id" on "b2b_quote_message" ("quote_id") where deleted_at is null;`,
    );
  }
  override async down(): Promise<void> {
    this.addSql(
      `update "b2b_proposition" set "status" = 'withdrawn' where "status" in ('requested','customer_rejected','merchant_rejected');`,
    );
    this.addSql(
      `alter table "b2b_proposition" drop constraint if exists "b2b_proposition_status_check";`,
    );
    this.addSql(
      `alter table "b2b_proposition" add constraint "b2b_proposition_status_check" check ("status" in ('draft','published','changes_requested','confirmed','withdrawn'));`,
    );
    this.addSql(
      `alter table "b2b_proposition" drop column if exists "origin", drop column if exists "source_cart_id", drop column if exists "expires_at";`,
    );
    this.addSql(
      `drop table if exists "b2b_quote_message"; drop table if exists "b2b_quote_settings";`,
    );
  }
}
