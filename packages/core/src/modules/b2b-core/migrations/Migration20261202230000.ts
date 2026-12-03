import { Migration } from "@medusajs/framework/mikro-orm/migrations";

/** Retire the former informative merchant assignment only. Native identities and
 * Company data stay in their own tables. Export associations before upgrading;
 * down recreates their empty schema, it cannot recover removed associations. */
export class Migration20261202230000 extends Migration {
  override async up(): Promise<void> {
    // RESTRICT is intentional: unknown external dependants must stop migration
    // rather than being dropped together with the retired association table.
    this.addSql(`drop table if exists "b2b_sales_representative";`);
  }

  override async down(): Promise<void> {
    this.addSql(`create table if not exists "b2b_sales_representative" (
      "id" text not null,
      "company_id" text not null,
      "user_id" text not null,
      "created_at" timestamptz not null default now(),
      "updated_at" timestamptz not null default now(),
      "deleted_at" timestamptz null,
      constraint "b2b_sales_representative_pkey" primary key ("id")
    );`);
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
    this.addSql(`do $$ begin
      if not exists (select 1 from pg_constraint where conrelid = 'b2b_sales_representative'::regclass and conname = 'b2b_sales_representative_company_id_foreign') then
        alter table "b2b_sales_representative" add constraint "b2b_sales_representative_company_id_foreign" foreign key ("company_id") references "b2b_company" ("id") on update cascade on delete restrict not valid;
      end if;
    end $$;`);
  }
}
