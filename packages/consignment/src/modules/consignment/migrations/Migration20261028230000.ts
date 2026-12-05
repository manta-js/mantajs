import { Migration } from "@medusajs/framework/mikro-orm/migrations";
export class Migration20261028230000 extends Migration {
  async up(): Promise<void> {
    this.addSql(
      `create table "consignment_sales_report" ("id" text not null primary key, "operation_key" text not null, "fingerprint" text not null, "stock_location_id" text not null, "company_id" text not null, "declarant_id" text not null, "period_start" timestamptz not null, "period_end" timestamptz not null, "declared_at" timestamptz not null, "status" text not null default 'draft', "validated_at" timestamptz null, "snapshot" jsonb not null, "plan" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "sales_period_valid" check (period_start<=period_end), constraint "sales_status_valid" check ((status='draft' and validated_at is null) or (status='validated' and validated_at is not null)));`,
    );
    this.addSql(
      `create unique index "IDX_sales_operation_key" on "consignment_sales_report" (operation_key) where deleted_at is null; create index "IDX_sales_store_period" on "consignment_sales_report" (stock_location_id,period_end);`,
    );
    this.addSql(
      `create table "consignment_sales_report_line" ("id" text not null primary key, "variant_id" text not null, "quantity" integer not null check (quantity>0), "position" integer not null, "report_id" text not null references "consignment_sales_report"(id) on delete cascade, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null); create unique index "IDX_sales_line_variant" on "consignment_sales_report_line" (report_id,variant_id) where deleted_at is null;`,
    );
  }
  async down(): Promise<void> {
    this.addSql(
      `drop table if exists "consignment_sales_report_line"; drop table if exists "consignment_sales_report";`,
    );
  }
}
