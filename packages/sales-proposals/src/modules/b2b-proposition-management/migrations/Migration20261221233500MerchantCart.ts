import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261221233500MerchantCart extends Migration {
  override async up(): Promise<void> {
    this.addSql(`alter table "b2b_quote_settings" add column if not exists "merchant_cart" boolean not null default false;`);
  }
  override async down(): Promise<void> {
    this.addSql(`alter table "b2b_quote_settings" drop column if exists "merchant_cart";`);
  }
}
