import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261218140000SalesSettings extends Migration {
  override async up(): Promise<void> {
    this.addSql(`alter table "b2b_quote_settings"
      add column if not exists "assistance" boolean not null default false,
      add column if not exists "messages" boolean not null default false,
      add column if not exists "changes" boolean not null default false;`);
  }
  override async down(): Promise<void> {
    this.addSql(`alter table "b2b_quote_settings"
      drop column "assistance", drop column "messages", drop column "changes";`);
  }
}
