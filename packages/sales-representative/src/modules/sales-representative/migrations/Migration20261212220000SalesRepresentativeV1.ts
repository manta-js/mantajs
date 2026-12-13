import { Migration } from "@medusajs/framework/mikro-orm/migrations";

/** Fresh V1 schema. This does not migrate the unpublished advanced prototype. */
export class Migration20261212220000SalesRepresentativeV1 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`create table if not exists "sales_assignment" ("id" text not null primary key, "user_id" text not null, "company_id" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null);`);
    this.addSql(`create unique index if not exists "IDX_sales_assignment_company_id_unique" on "sales_assignment" ("company_id") where deleted_at is null;`);
    this.addSql(`create index if not exists "IDX_sales_assignment_user_id" on "sales_assignment" ("user_id") where deleted_at is null;`);
    this.addSql(`create index if not exists "IDX_sales_assignment_company_id" on "sales_assignment" ("company_id") where deleted_at is null;`);
    this.addSql(`create index if not exists "IDX_sales_assignment_deleted_at" on "sales_assignment" ("deleted_at") where deleted_at is null;`);
    this.addSql(`create table if not exists "sales_fact" ("id" text not null primary key, "name" text not null, "company_id" text not null, "subject_type" text not null, "subject_id" text not null, "dedupe_key" text not null, "occurred_at" timestamptz not null, "representatives" jsonb not null, "responsible_user_id" text null, "actor_id" text null, "actor_type" text null, "source_type" text null, "source_id" text null, "currency_code" text null, "amount" text null, "payload" jsonb not null, "state" text not null default 'committed' check ("state" in ('prepared','committed')), "committed_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null);`);
    this.addSql(`create unique index if not exists "IDX_sales_fact_dedupe_key_unique" on "sales_fact" ("dedupe_key") where deleted_at is null;`);
    this.addSql(`create index if not exists "IDX_sales_fact_company_id" on "sales_fact" ("company_id") where deleted_at is null;`);
    this.addSql(`create index if not exists "IDX_sales_fact_deleted_at" on "sales_fact" ("deleted_at") where deleted_at is null;`);
    this.addSql(`create index if not exists "IDX_sales_fact_responsibility" on "sales_fact" ("responsible_user_id", "subject_type", "subject_id") where deleted_at is null and state='committed';`);
    this.addSql(`create table if not exists "sales_audit" ("id" text not null primary key, "action" text not null, "actor_id" text not null, "subject_type" text not null, "subject_id" text not null, "payload" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null);`);
    this.addSql(`create index if not exists "IDX_sales_audit_deleted_at" on "sales_audit" ("deleted_at") where deleted_at is null;`);
  }
  override async down(): Promise<void> {
    this.addSql(`do $$ begin if exists(select 1 from sales_fact) or exists(select 1 from sales_assignment) or exists(select 1 from sales_audit) then raise exception 'Export sales responsibility history before rollback'; end if; end $$;`);
    this.addSql(`drop table if exists "sales_audit";`);
    this.addSql(`drop table if exists "sales_fact";`);
    this.addSql(`drop table if exists "sales_assignment";`);
  }
}
