import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261027234443 extends Migration {
  override async up(): Promise<void> {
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
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "b2b_company_payment_policy" cascade;`);
  }
}
