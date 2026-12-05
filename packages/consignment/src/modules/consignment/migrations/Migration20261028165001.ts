import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261028165001 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "consignment_request_line" drop constraint if exists "consignment_request_line_request_id_variant_id_unique";`,
    );
    this.addSql(
      `alter table if exists "consignment_request" drop constraint if exists "consignment_request_operation_key_unique";`,
    );
    this.addSql(
      `create table if not exists "consignment_request" ("id" text not null, "operation_key" text not null, "fingerprint" text not null, "company_id" text not null, "stock_location_id" text not null, "creator_id" text not null, "status" text check ("status" in ('draft', 'submitted', 'approved', 'rejected', 'cancelled')) not null default 'draft', "submitted_at" timestamptz null, "decision_actor_id" text null, "decision_at" timestamptz null, "rejection_reason" text null, "approval_snapshot" jsonb null, "cancelled_at" timestamptz null, "cancelled_by" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "consignment_request_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_consignment_request_operation_key_unique" ON "consignment_request" ("operation_key") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_consignment_request_deleted_at" ON "consignment_request" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "consignment_request_line" ("id" text not null, "variant_id" text not null, "quantity" integer not null, "position" integer not null, "request_id" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "consignment_request_line_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_consignment_request_line_request_id" ON "consignment_request_line" ("request_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_consignment_request_line_deleted_at" ON "consignment_request_line" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_consignment_request_line_request_id_variant_id_unique" ON "consignment_request_line" ("request_id", "variant_id") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `alter table if exists "consignment_request_line" add constraint "consignment_request_line_request_id_foreign" foreign key ("request_id") references "consignment_request" ("id") on update cascade on delete cascade;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(
      `alter table if exists "consignment_request_line" drop constraint if exists "consignment_request_line_request_id_foreign";`,
    );

    this.addSql(`drop table if exists "consignment_request" cascade;`);

    this.addSql(`drop table if exists "consignment_request_line" cascade;`);
  }
}
