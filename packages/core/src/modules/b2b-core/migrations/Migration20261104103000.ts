import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261104103000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "b2b_company" drop column if exists "email", drop column if exists "phone";`,
    );
  }
  override async down(): Promise<void> {
    this.addSql(
      `alter table if exists "b2b_company" add column if not exists "email" text null, add column if not exists "phone" text null;`,
    );
  }
}
