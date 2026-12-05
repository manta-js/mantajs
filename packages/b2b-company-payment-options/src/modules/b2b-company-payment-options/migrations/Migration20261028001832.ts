import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261028001832 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "b2b_payment_term_template" drop constraint if exists "b2b_payment_term_template_code_version_unique";`,
    );
    this.addSql(
      `alter table if exists "b2b_payment_schedule_event" drop constraint if exists "b2b_payment_schedule_event_event_key_unique";`,
    );
    this.addSql(
      `alter table if exists "b2b_payment_request" drop constraint if exists "b2b_payment_request_request_key_unique";`,
    );
    this.addSql(
      `alter table if exists "b2b_payment_installment" drop constraint if exists "b2b_payment_installment_schedule_id_code_unique";`,
    );
    this.addSql(
      `alter table if exists "b2b_payment_allocation" drop constraint if exists "b2b_payment_allocation_movement_key_unique";`,
    );
    this.addSql(
      `alter table if exists "b2b_payment_agreement" drop constraint if exists "b2b_payment_agreement_company_id_version_unique";`,
    );
    this.addSql(
      `alter table if exists "b2b_order_payment_schedule" drop constraint if exists "b2b_order_payment_schedule_order_id_unique";`,
    );
    this.addSql(
      `alter table if exists "b2b_company_payment_policy" drop constraint if exists "b2b_company_payment_policy_company_id_unique";`,
    );
    this.addSql(
      `create table if not exists "b2b_company_payment_policy" ("id" text not null, "company_id" text not null, "methods" jsonb not null, "version" integer not null default 1, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "b2b_company_payment_policy_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_b2b_company_payment_policy_company_id_unique" ON "b2b_company_payment_policy" ("company_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_b2b_company_payment_policy_deleted_at" ON "b2b_company_payment_policy" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "b2b_order_payment_schedule" ("id" text not null, "order_id" text not null, "company_id" text not null, "agreement_version" integer not null, "snapshot" jsonb not null, "signature" text not null, "status" text check ("status" in ('active', 'canceled')) not null default 'active', "revision" integer not null default 1, "native_total" numeric not null, "currency_code" text not null, "raw_native_total" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "b2b_order_payment_schedule_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_b2b_order_payment_schedule_order_id_unique" ON "b2b_order_payment_schedule" ("order_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_b2b_order_payment_schedule_deleted_at" ON "b2b_order_payment_schedule" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "b2b_payment_agreement" ("id" text not null, "company_id" text not null, "version" integer not null, "methods" jsonb not null, "granted_by" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "b2b_payment_agreement_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_b2b_payment_agreement_deleted_at" ON "b2b_payment_agreement" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_b2b_payment_agreement_company_id_version_unique" ON "b2b_payment_agreement" ("company_id", "version") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "b2b_payment_allocation" ("id" text not null, "schedule_id" text not null, "installment_code" text not null, "movement_key" text not null, "native_id" text not null, "kind" text check ("kind" in ('capture', 'refund')) not null, "amount" numeric not null, "payment_id" text not null, "payment_collection_id" text not null, "raw_amount" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "b2b_payment_allocation_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_b2b_payment_allocation_movement_key_unique" ON "b2b_payment_allocation" ("movement_key") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_b2b_payment_allocation_deleted_at" ON "b2b_payment_allocation" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "b2b_payment_installment" ("id" text not null, "schedule_id" text not null, "code" text not null, "amount" numeric not null, "paid" numeric not null default 0, "provider_id" text not null, "due_event" text not null, "due_at" timestamptz null, "days" integer not null default 0, "status" text check ("status" in ('planned', 'due', 'partially_paid', 'paid', 'overdue', 'canceled')) not null default 'planned', "raw_amount" jsonb not null, "raw_paid" jsonb not null default '{"value":"0","precision":20}', "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "b2b_payment_installment_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_b2b_payment_installment_deleted_at" ON "b2b_payment_installment" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_b2b_payment_installment_schedule_id_code_unique" ON "b2b_payment_installment" ("schedule_id", "code") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "b2b_payment_request" ("id" text not null, "order_id" text not null, "request_key" text not null, "amount" numeric not null, "currency_code" text not null, "provider_id" text not null, "allocation_plan" jsonb not null, "payment_collection_id" text null, "payment_session_id" text null, "status" text check ("status" in ('creating', 'pending', 'authorized', 'paid', 'canceled')) not null default 'creating', "manual_reference" text null, "created_by" text null, "raw_amount" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "b2b_payment_request_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_b2b_payment_request_request_key_unique" ON "b2b_payment_request" ("request_key") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_b2b_payment_request_deleted_at" ON "b2b_payment_request" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "b2b_payment_schedule_event" ("id" text not null, "schedule_id" text not null, "event_key" text not null, "event" text not null, "occurred_at" timestamptz not null, "created_by" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "b2b_payment_schedule_event_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_b2b_payment_schedule_event_event_key_unique" ON "b2b_payment_schedule_event" ("event_key") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_b2b_payment_schedule_event_deleted_at" ON "b2b_payment_schedule_event" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "b2b_payment_term_template" ("id" text not null, "code" text not null, "version" integer not null, "label" text not null, "terms" jsonb not null, "created_by" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "b2b_payment_term_template_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_b2b_payment_term_template_deleted_at" ON "b2b_payment_term_template" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_b2b_payment_term_template_code_version_unique" ON "b2b_payment_term_template" ("code", "version") WHERE deleted_at IS NULL;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "b2b_order_payment_schedule" cascade;`);

    this.addSql(`drop table if exists "b2b_payment_agreement" cascade;`);

    this.addSql(`drop table if exists "b2b_payment_allocation" cascade;`);

    this.addSql(`drop table if exists "b2b_payment_installment" cascade;`);

    this.addSql(`drop table if exists "b2b_payment_request" cascade;`);

    this.addSql(`drop table if exists "b2b_payment_schedule_event" cascade;`);

    this.addSql(`drop table if exists "b2b_payment_term_template" cascade;`);
  }
}
