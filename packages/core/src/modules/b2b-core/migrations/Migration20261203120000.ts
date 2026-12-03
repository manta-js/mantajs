import { Migration } from "@medusajs/framework/mikro-orm/migrations";
export class Migration20261203120000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`create table if not exists "b2b_campaign_context" (
      "id" text not null, "campaign_id" text not null,
      "commerce_type" text not null check ("commerce_type" in ('b2b', 'b2c')),
      "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(),
      "deleted_at" timestamptz null, constraint "b2b_campaign_context_pkey" primary key ("id")
    );`);
    this.addSql(`create unique index if not exists "IDX_b2b_campaign_context_campaign" on "b2b_campaign_context" ("campaign_id") where "deleted_at" is null;`);
    this.addSql(`create index if not exists "IDX_b2b_campaign_context_deleted_at" on "b2b_campaign_context" ("deleted_at") where "deleted_at" is null;`);
  }
  override async down(): Promise<void> {
    this.addSql(`drop table if exists "b2b_campaign_context";`);
  }
}
