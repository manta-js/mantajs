import { Migration } from "@medusajs/framework/mikro-orm/migrations";
export class Migration20261028113000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "b2b_payment_shop_catalog" ("id" text not null, "scope" text not null, "methods" jsonb not null, "version" integer not null default 1, "changed_by" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "b2b_payment_shop_catalog_pkey" primary key ("id"));`,
    );
    this.addSql(
      `create unique index if not exists "IDX_b2b_payment_shop_catalog_scope_version_unique" on "b2b_payment_shop_catalog" ("scope","version") where deleted_at is null;`,
    );
    this.addSql(
      `create index if not exists "IDX_b2b_payment_shop_catalog_deleted_at" on "b2b_payment_shop_catalog" ("deleted_at") where deleted_at is null;`,
    );
    this.addSql(
      `create table if not exists "b2b_payment_policy_override" ("id" text not null, "scope" text not null, "company_id" text not null, "resource_id" text null, "overrides" jsonb not null, "version" integer not null default 1, "changed_by" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "b2b_payment_policy_override_pkey" primary key ("id"));`,
    );
    this.addSql(
      `create unique index if not exists "IDX_b2b_payment_policy_override_scope_version_unique" on "b2b_payment_policy_override" ("scope","version") where deleted_at is null;`,
    );
    this.addSql(
      `create index if not exists "IDX_b2b_payment_policy_override_deleted_at" on "b2b_payment_policy_override" ("deleted_at") where deleted_at is null;`,
    );
  }
  override async down(): Promise<void> {
    this.addSql(`drop table if exists "b2b_payment_policy_override" cascade;`);
    this.addSql(`drop table if exists "b2b_payment_shop_catalog" cascade;`);
  }
}
