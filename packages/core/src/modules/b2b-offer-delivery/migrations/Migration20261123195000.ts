import { Migration } from "@medusajs/framework/mikro-orm/migrations";

/** Independent additive outbox. No commercial stage or revision is changed. */
export class Migration20261123195000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`create table if not exists "b2b_offer_delivery_request" (
      "id" text not null, "company_id" text not null, "proposition_id" text not null,
      "revision" integer not null, "channel" text not null check ("channel" in ('email')),
      "request_key" text not null, "native_key" text not null,
      "state" text not null default 'pending' check ("state" in ('pending','submitted','failed','superseded','requires_review')),
      "notification_id" text null, "last_error" text null, "submitted_at" timestamptz null,
      "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null,
      constraint "b2b_offer_delivery_request_pkey" primary key ("id")
    );`);
    this.addSql(
      `create unique index if not exists "IDX_b2b_offer_delivery_request_request_key_unique" on "b2b_offer_delivery_request" ("request_key") where "deleted_at" is null;`,
    );
    this.addSql(
      `create unique index if not exists "IDX_b2b_offer_delivery_request_native_key_unique" on "b2b_offer_delivery_request" ("native_key") where "deleted_at" is null;`,
    );
    for (const column of ["company_id", "proposition_id", "deleted_at"])
      this.addSql(
        `create index if not exists "IDX_b2b_offer_delivery_request_${column}" on "b2b_offer_delivery_request" ("${column}") where "deleted_at" is null;`,
      );
  }
  override async down(): Promise<void> {
    this.addSql(`drop table if exists "b2b_offer_delivery_request" cascade;`);
  }
}
