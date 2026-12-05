import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261028000725 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "weight_rate_card" ("id" text not null, "name" text not null, "active_version_id" text null, "archived" boolean not null default false, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "weight_rate_card_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_weight_rate_card_deleted_at" ON "weight_rate_card" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "weight_rate_version" ("id" text not null, "rate_card_id" text not null, "tariff" jsonb not null, "published_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "weight_rate_version_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_weight_rate_version_rate_card_id" ON "weight_rate_version" ("rate_card_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_weight_rate_version_deleted_at" ON "weight_rate_version" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "weight_rate_card" cascade;`);

    this.addSql(`drop table if exists "weight_rate_version" cascade;`);
  }
}
