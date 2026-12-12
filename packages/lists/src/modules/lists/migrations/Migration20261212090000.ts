import { Migration } from "@medusajs/framework/mikro-orm/migrations";
export class Migration20261212090000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table "saved_list" ("id" text primary key,"scope" text not null check ("scope" in ('personal','company','template')),"customer_id" text null,"company_id" text null,"title" text not null check(length(trim("title")) between 1 and 200),"published" boolean not null default false,"created_at" timestamptz not null default now(),"updated_at" timestamptz not null default now(),"deleted_at" timestamptz null,check (("scope"='personal' and "customer_id" is not null and "company_id" is null and not "published") or ("scope"='company' and "company_id" is not null and "customer_id" is null and not "published") or ("scope"='template' and "customer_id" is null and "company_id" is null)));`,
    );
    this.addSql(
      `create table "saved_list_item" ("id" text primary key,"list_id" text not null references "saved_list"("id") on delete cascade,"variant_id" text not null,"quantity" integer not null check ("quantity" between 1 and 10000),"created_at" timestamptz not null default now(),"updated_at" timestamptz not null default now(),"deleted_at" timestamptz null);`,
    );
    this.addSql(
      `create unique index "IDX_saved_list_variant" on "saved_list_item" ("list_id","variant_id") where "deleted_at" is null;`,
    );
    this.addSql(
      `create index "IDX_saved_list_owner" on "saved_list" ("scope","customer_id","company_id") where "deleted_at" is null;`,
    );
    this.addSql(
      `create index "IDX_saved_list_template" on "saved_list" ("scope","published") where "deleted_at" is null;`,
    );
    this.addSql(
      `create table "lists_settings" ("id" text primary key,"enabled" boolean not null default true,"personal_enabled" boolean not null default true,"company_enabled" boolean not null default true,"templates_enabled" boolean not null default true,"created_at" timestamptz not null default now(),"updated_at" timestamptz not null default now(),"deleted_at" timestamptz null);`,
    );
  }
  override async down(): Promise<void> {
    this.addSql(
      `do $$ begin if exists(select 1 from "saved_list") then raise exception 'Lists rollback would destroy saved lists'; end if; end $$;`,
    );
    this.addSql(
      'drop table if exists "saved_list_item"; drop table if exists "saved_list"; drop table if exists "lists_settings";',
    );
  }
}
