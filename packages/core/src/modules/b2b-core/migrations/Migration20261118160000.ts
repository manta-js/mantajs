import { Migration } from "@medusajs/framework/mikro-orm/migrations";

/** Placement becomes the durable Company origin: one live placement per order. */
export class Migration20261118160000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "b2b_order_placement" add column if not exists "order_id" text null;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_b2b_order_placement_order_id_unique" ON "b2b_order_placement" ("order_id") WHERE deleted_at IS NULL AND order_id IS NOT NULL;`,
    );
  }
  override async down(): Promise<void> {
    this.addSql(
      `drop index if exists "IDX_b2b_order_placement_order_id_unique";`,
    );
    this.addSql(
      `alter table if exists "b2b_order_placement" drop column if exists "order_id";`,
    );
  }
}
