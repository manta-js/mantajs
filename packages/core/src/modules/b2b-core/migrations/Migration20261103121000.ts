import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261103121000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table "b2b_company" add column if not exists "email" text null, add column if not exists "phone" text null, add column if not exists "metadata" jsonb null;`,
    );
    this.addSql(
      `alter table "b2b_cart_context" add column if not exists "origin" text not null default 'legacy' check ("origin" in ('store', 'admin', 'import', 'system', 'legacy'));`,
    );
    this.addSql(
      `alter table "b2b_order_context" alter column "customer_id" drop not null, add column if not exists "origin" text not null default 'legacy' check ("origin" in ('store', 'admin', 'import', 'system', 'legacy')), add column if not exists "placed_by_actor_type" text null check ("placed_by_actor_type" in ('customer', 'user', 'system')), add column if not exists "placed_by_actor_id" text null, add column if not exists "snapshot_version" integer not null default 1;`,
    );
    this.addSql(
      `create table if not exists "b2b_company_group" ("id" text not null, "name" text not null, "description" text null, "metadata" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "b2b_company_group_pkey" primary key ("id"));`,
    );
    this.addSql(
      `create index if not exists "IDX_b2b_company_group_deleted_at" on "b2b_company_group" ("deleted_at") where deleted_at is null;`,
    );
    this.addSql(
      `create table if not exists "b2b_company_group_membership" ("id" text not null, "company_id" text not null, "company_group_id" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "b2b_company_group_membership_pkey" primary key ("id"), constraint "b2b_company_group_membership_company_id_foreign" foreign key ("company_id") references "b2b_company" ("id") on update cascade on delete restrict, constraint "b2b_company_group_membership_company_group_id_foreign" foreign key ("company_group_id") references "b2b_company_group" ("id") on update cascade on delete restrict);`,
    );
    this.addSql(
      `create unique index if not exists "IDX_b2b_company_group_membership_pair" on "b2b_company_group_membership" ("company_id", "company_group_id") where deleted_at is null;`,
    );
    for (const column of ["company_id", "company_group_id", "deleted_at"])
      this.addSql(
        `create index if not exists "IDX_b2b_company_group_membership_${column}" on "b2b_company_group_membership" ("${column}") where deleted_at is null;`,
      );
    // NOT VALID preserves legacy orphan references while enforcing all future writes.
    // Operators may validate these constraints after repairing pre-existing anomalies.
    for (const table of [
      "b2b_company_address",
      "b2b_buyer",
      "b2b_cart_context",
      "b2b_order_context",
      "b2b_sales_representative",
    ])
      this.addSql(
        `do $$ begin if not exists (select 1 from pg_constraint where conname = '${table}_company_id_foreign') then alter table "${table}" add constraint "${table}_company_id_foreign" foreign key ("company_id") references "b2b_company" ("id") on update cascade on delete restrict not valid; end if; end $$;`,
      );
  }

  override async down(): Promise<void> {
    this.addSql(
      `do $$ begin if exists (select 1 from "b2b_order_context" where "customer_id" is null) then raise exception 'Cannot roll back B2B Core while merchant-origin Orders have no Customer. Preserve these Orders or migrate their attribution explicitly before rollback.'; end if; end $$;`,
    );
    for (const table of [
      "b2b_company_address",
      "b2b_buyer",
      "b2b_cart_context",
      "b2b_order_context",
      "b2b_sales_representative",
    ])
      this.addSql(
        `alter table "${table}" drop constraint if exists "${table}_company_id_foreign";`,
      );
    this.addSql(`drop table if exists "b2b_company_group_membership";`);
    this.addSql(`drop table if exists "b2b_company_group";`);
    this.addSql(
      `alter table "b2b_order_context" alter column "customer_id" set not null, drop column if exists "origin", drop column if exists "placed_by_actor_type", drop column if exists "placed_by_actor_id", drop column if exists "snapshot_version";`,
    );
    this.addSql(
      `alter table "b2b_cart_context" drop column if exists "origin";`,
    );
    this.addSql(
      `alter table "b2b_company" drop column if exists "email", drop column if exists "phone", drop column if exists "metadata";`,
    );
  }
}
