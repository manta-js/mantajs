import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261213044928DraftPlacement extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "b2b_proposition_placement_attempt" drop constraint if exists "b2b_proposition_placement_attempt_idempotency_key_unique";`);
    this.addSql(`alter table if exists "b2b_proposition_acceptance" drop constraint if exists "b2b_proposition_acceptance_idempotency_key_unique";`);
    this.addSql(`create table if not exists "b2b_proposition_acceptance" ("id" text not null, "proposition_id" text not null, "company_id" text not null, "draft_order_id" text not null, "revision" integer not null, "accepted_by_customer_id" text not null, "accepted_by_buyer_id" text not null, "accepted_at" timestamptz not null, "snapshot" jsonb not null, "commercial_signature" text not null, "financial_snapshot" jsonb not null, "snapshot_hash" text not null, "idempotency_key" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "b2b_proposition_acceptance_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_b2b_proposition_acceptance_proposition_id" ON "b2b_proposition_acceptance" ("proposition_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_b2b_proposition_acceptance_company_id" ON "b2b_proposition_acceptance" ("company_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_b2b_proposition_acceptance_idempotency_key_unique" ON "b2b_proposition_acceptance" ("idempotency_key") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_b2b_proposition_acceptance_deleted_at" ON "b2b_proposition_acceptance" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_b2b_proposition_acceptance_revision" ON "b2b_proposition_acceptance" ("proposition_id", "revision") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "b2b_proposition_placement_attempt" ("id" text not null, "proposition_id" text not null, "company_id" text not null, "draft_order_id" text not null, "revision" integer not null, "acceptance_id" text not null, "customer_id" text not null, "buyer_id" text not null, "role" text check ("role" in ('admin', 'employee')) not null, "authority_hash" text not null, "snapshot" jsonb not null, "snapshot_hash" text not null, "idempotency_key" text not null, "state" text check ("state" in ('preparing', 'prepared', 'provider_pending', 'session_bound', 'converting', 'converted', 'committed', 'canceled', 'reconciliation_required')) not null default 'preparing', "receipts" jsonb not null default '{}', "payment_sessions" jsonb not null default '[]', "confirmation_input" jsonb null, "native_conversion" text null, "order_id" text null, "version" integer not null default 1, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "b2b_proposition_placement_attempt_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_b2b_proposition_placement_attempt_proposition_id" ON "b2b_proposition_placement_attempt" ("proposition_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_b2b_proposition_placement_attempt_company_id" ON "b2b_proposition_placement_attempt" ("company_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_b2b_proposition_placement_attempt_draft_order_id" ON "b2b_proposition_placement_attempt" ("draft_order_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_b2b_proposition_placement_attempt_idempotency_key_unique" ON "b2b_proposition_placement_attempt" ("idempotency_key") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_b2b_proposition_placement_attempt_deleted_at" ON "b2b_proposition_placement_attempt" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_b2b_proposition_placement_live_draft" ON "b2b_proposition_placement_attempt" ("draft_order_id") WHERE state <> 'canceled' AND deleted_at IS NULL;`);
    // A commercial acceptance is an append-only fact, including its original actor.
    this.addSql(`create function b2b_proposition_acceptance_immutable() returns trigger language plpgsql as $$ begin raise exception 'Commercial acceptance is immutable'; end $$;`);
    this.addSql(`create trigger b2b_proposition_acceptance_immutable before update or delete on b2b_proposition_acceptance for each row execute function b2b_proposition_acceptance_immutable();`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "b2b_proposition_acceptance" cascade;`);
    this.addSql(`drop function if exists b2b_proposition_acceptance_immutable();`);

    this.addSql(`drop table if exists "b2b_proposition_placement_attempt" cascade;`);
  }

}
