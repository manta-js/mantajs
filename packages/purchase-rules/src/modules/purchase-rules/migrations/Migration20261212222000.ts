import { Migration } from "@medusajs/framework/mikro-orm/migrations";
/** Product rules remain untouched and become inherited lots for each variant.
 * No cross-module lookup or fan-out; old fingerprints/retries are preserved. */
export class Migration20261212222000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`alter table "purchase_rule_version" add column if not exists "variant_id" text null;`);
    this.addSql(`alter table "purchase_rule_version" add constraint "purchase_rule_variant_quantity_only" check ("variant_id" is null or "kind"='quantity');`);
    this.addSql(`create index if not exists "IDX_purchase_rule_variant_lookup" on "purchase_rule_version" ("product_id","variant_id","rule_key","version" desc) where "deleted_at" is null and "kind"='quantity';`);
  }
  override async down(): Promise<void> {
    this.addSql(`do $$ begin if exists(select 1 from "purchase_rule_version" where "variant_id" is not null) then raise exception 'Purchase Rules rollback would erase variant rule identity'; end if; end $$;`);
    this.addSql(`drop index if exists "IDX_purchase_rule_variant_lookup";`);
    this.addSql(`alter table "purchase_rule_version" drop constraint if exists "purchase_rule_variant_quantity_only";`);
    this.addSql(`alter table "purchase_rule_version" drop column if exists "variant_id";`);
  }
}
