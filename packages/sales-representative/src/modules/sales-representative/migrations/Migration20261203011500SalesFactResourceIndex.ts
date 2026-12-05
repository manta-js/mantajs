import { Migration } from "@medusajs/framework/mikro-orm/migrations";

/** Page enrichments address resources, rather than scan the commercial history. */
export class Migration20261203011500SalesFactResourceIndex extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create index if not exists "IDX_sales_fact_resource" on sales_fact(subject_type,subject_id,occurred_at desc,id desc) where deleted_at is null and state='committed';`,
    );
  }
  override async down(): Promise<void> {
    this.addSql('drop index if exists "IDX_sales_fact_resource";');
  }
}
