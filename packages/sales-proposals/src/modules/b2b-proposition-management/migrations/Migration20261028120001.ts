import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261028120001 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table "b2b_proposition" add constraint "b2b_proposition_origin_check" check ("origin" in ('merchant','customer'));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_b2b_quote_message_deleted_at" ON "b2b_quote_message" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_b2b_quote_settings_deleted_at" ON "b2b_quote_settings" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
  }
  override async down(): Promise<void> {
    this.addSql(`drop index if exists "IDX_b2b_quote_settings_deleted_at";`);
    this.addSql(`drop index if exists "IDX_b2b_quote_message_deleted_at";`);
    this.addSql(
      `alter table "b2b_proposition" drop constraint if exists "b2b_proposition_origin_check";`,
    );
  }
}
