import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261027224428 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "b2b_order_context" drop constraint if exists "b2b_order_context_order_id_unique";`,
    );
    this.addSql(
      `alter table if exists "b2b_company" drop constraint if exists "b2b_company_slug_unique";`,
    );
    this.addSql(
      `alter table if exists "b2b_cart_context" drop constraint if exists "b2b_cart_context_cart_id_unique";`,
    );
    this.addSql(
      `alter table if exists "b2b_buyer" drop constraint if exists "b2b_buyer_company_id_customer_id_unique";`,
    );
    this.addSql(
      `create table if not exists "b2b_buyer" ("id" text not null, "company_id" text not null, "customer_id" text not null, "active" boolean not null default true, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "b2b_buyer_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_b2b_buyer_company_id" ON "b2b_buyer" ("company_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_b2b_buyer_customer_id" ON "b2b_buyer" ("customer_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_b2b_buyer_deleted_at" ON "b2b_buyer" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_b2b_buyer_company_id_customer_id_unique" ON "b2b_buyer" ("company_id", "customer_id") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "b2b_cart_context" ("id" text not null, "cart_id" text not null, "company_id" text not null, "customer_id" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "b2b_cart_context_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_b2b_cart_context_cart_id_unique" ON "b2b_cart_context" ("cart_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_b2b_cart_context_company_id" ON "b2b_cart_context" ("company_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_b2b_cart_context_customer_id" ON "b2b_cart_context" ("customer_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_b2b_cart_context_deleted_at" ON "b2b_cart_context" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "b2b_company" ("id" text not null, "name" text not null, "slug" text not null, "currency_code" text not null default 'eur', "status" text check ("status" in ('active', 'suspended')) not null default 'active', "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "b2b_company_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_b2b_company_slug_unique" ON "b2b_company" ("slug") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_b2b_company_deleted_at" ON "b2b_company" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "b2b_company_address" ("id" text not null, "company_id" text not null, "kind" text check ("kind" in ('billing', 'shipping')) not null, "label" text not null, "first_name" text not null default '', "last_name" text not null default '', "company" text not null default '', "address_1" text not null, "address_2" text null, "city" text not null, "postal_code" text not null, "country_code" text not null, "phone" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "b2b_company_address_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_b2b_company_address_company_id" ON "b2b_company_address" ("company_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_b2b_company_address_deleted_at" ON "b2b_company_address" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "b2b_order_context" ("id" text not null, "order_id" text not null, "company_id" text not null, "customer_id" text not null, "snapshot" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "b2b_order_context_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_b2b_order_context_order_id_unique" ON "b2b_order_context" ("order_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_b2b_order_context_company_id" ON "b2b_order_context" ("company_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_b2b_order_context_customer_id" ON "b2b_order_context" ("customer_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_b2b_order_context_deleted_at" ON "b2b_order_context" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "b2b_buyer" cascade;`);

    this.addSql(`drop table if exists "b2b_cart_context" cascade;`);

    this.addSql(`drop table if exists "b2b_company" cascade;`);

    this.addSql(`drop table if exists "b2b_company_address" cascade;`);

    this.addSql(`drop table if exists "b2b_order_context" cascade;`);
  }
}
