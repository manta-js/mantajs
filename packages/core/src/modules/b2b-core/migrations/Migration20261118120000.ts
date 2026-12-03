import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261118120000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "b2b_commerce_setting" ("id" text not null, "scope" text not null, "mode" text check ("mode" in ('mixed', 'b2b_only')) not null default 'mixed', "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "b2b_commerce_setting_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_b2b_commerce_setting_scope_unique" ON "b2b_commerce_setting" ("scope") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `create index if not exists "IDX_b2b_commerce_setting_deleted_at" on "b2b_commerce_setting" ("deleted_at") where deleted_at is null;`,
    );
  }
  override async down(): Promise<void> {
    this.addSql(`drop table if exists "b2b_commerce_setting" cascade;`);
  }
}
