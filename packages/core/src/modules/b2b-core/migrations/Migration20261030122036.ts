import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261030122036 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`do $$ begin
      if exists (select company_id from b2b_company_address where kind = 'billing' and deleted_at is null group by company_id having count(*) > 1) then
        raise exception 'B2B Core: companies have multiple billing addresses. Resolve those duplicates before migrating; no addresses have been removed.';
      end if;
    end $$;`);
    this.addSql(
      `alter table if exists "b2b_sales_representative" drop constraint if exists "b2b_sales_representative_company_id_user_id_unique";`,
    );
    this.addSql(
      `create table if not exists "b2b_sales_representative" ("id" text not null, "company_id" text not null, "user_id" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "b2b_sales_representative_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_b2b_sales_representative_company_id" ON "b2b_sales_representative" ("company_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_b2b_sales_representative_user_id" ON "b2b_sales_representative" ("user_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_b2b_sales_representative_deleted_at" ON "b2b_sales_representative" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_b2b_sales_representative_company_id_user_id_unique" ON "b2b_sales_representative" ("company_id", "user_id") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `alter table if exists "b2b_company_address" add column if not exists "province" text null;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_b2b_company_single_billing" ON "b2b_company_address" ("company_id") WHERE kind = 'billing' AND deleted_at IS NULL;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "b2b_sales_representative" cascade;`);

    this.addSql(`drop index if exists "IDX_b2b_company_single_billing";`);
    this.addSql(
      `alter table if exists "b2b_company_address" drop column if exists "province";`,
    );
  }
}
