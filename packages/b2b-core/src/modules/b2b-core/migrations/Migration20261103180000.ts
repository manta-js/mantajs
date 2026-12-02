import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261103180000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "b2b_company_address" add column if not exists "metadata" jsonb null;`,
    );
    this.addSql(
      `alter table if exists "b2b_company_address" add column if not exists "is_default_shipping" boolean not null default false;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_b2b_company_default_shipping" ON "b2b_company_address" ("company_id") WHERE is_default_shipping = true AND deleted_at IS NULL;`,
    );
  }
  override async down(): Promise<void> {
    this.addSql(`drop index if exists "IDX_b2b_company_default_shipping";`);
    this.addSql(
      `alter table if exists "b2b_company_address" drop column if exists "is_default_shipping";`,
    );
    this.addSql(
      `alter table if exists "b2b_company_address" drop column if exists "metadata";`,
    );
  }
}
