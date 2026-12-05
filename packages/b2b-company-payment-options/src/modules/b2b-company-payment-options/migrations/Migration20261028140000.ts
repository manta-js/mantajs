import { Migration } from "@medusajs/framework/mikro-orm/migrations";
export class Migration20261028140000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "b2b_bank_transfer_setting" ("id" text not null, "scope" text not null, "settings" jsonb not null, "changed_by" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "b2b_bank_transfer_setting_pkey" primary key ("id"));`,
    );
    this.addSql(
      `create unique index if not exists "IDX_b2b_bank_setting_scope_unique" on "b2b_bank_transfer_setting" ("scope") where deleted_at is null;`,
    );
    this.addSql(
      `create table if not exists "b2b_bank_transfer_proof" ("id" text not null, "order_id" text not null, "company_id" text not null, "customer_id" text not null, "filename" text not null, "mime_type" text not null, "size" integer not null, "content_base64" text not null, "sha256" text not null, "commercial_digest" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "b2b_bank_transfer_proof_pkey" primary key ("id"));`,
    );
    this.addSql(
      `create index if not exists "IDX_b2b_bank_proof_order" on "b2b_bank_transfer_proof" ("order_id") where deleted_at is null;`,
    );
    this.addSql(
      `create table if not exists "b2b_bank_transfer_submission" ("id" text not null, "order_id" text not null, "company_id" text not null, "customer_id" text not null, "settings" jsonb not null, "status" text check ("status" in ('pending','approved','rejected')) not null default 'pending', "committed" boolean not null default false, "proof_id" text null, "accepted_at" timestamptz null, "reviewed_by" text null, "reviewed_at" timestamptz null, "review_reason" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "b2b_bank_transfer_submission_pkey" primary key ("id"));`,
    );
    this.addSql(
      `create unique index if not exists "IDX_b2b_bank_submission_order_unique" on "b2b_bank_transfer_submission" ("order_id") where deleted_at is null;`,
    );
    for (const table of [
      "b2b_bank_transfer_setting",
      "b2b_bank_transfer_proof",
      "b2b_bank_transfer_submission",
    ])
      this.addSql(
        `create index if not exists "IDX_${table}_deleted_at" on "${table}" ("deleted_at") where deleted_at is null;`,
      );
  }
  override async down(): Promise<void> {
    this.addSql(`drop table if exists "b2b_bank_transfer_submission" cascade;`);
    this.addSql(`drop table if exists "b2b_bank_transfer_proof" cascade;`);
    this.addSql(`drop table if exists "b2b_bank_transfer_setting" cascade;`);
  }
}
