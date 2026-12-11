import { Migration } from "@medusajs/framework/mikro-orm/migrations";

/**
 * Checkout saga and feature setting, plus database guards on the journal:
 * an available balance never goes negative and every amount is positive.
 * Fails if existing rows already violate a guard; reconcile them first.
 */
export class Migration20261211130000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`create table if not exists "company_credit_setting" ("id" text not null, "key" text not null, "enabled" boolean not null default true, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "company_credit_setting_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_company_credit_setting_key_unique" ON "company_credit_setting" ("key") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_company_credit_setting_deleted_at" ON "company_credit_setting" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "company_credit_checkout" ("id" text not null, "request_hash" text not null, "account_id" text not null, "cart_id" text not null, "amount" numeric not null, "raw_amount" jsonb not null, "generation" integer not null, "state" text check ("state" in ('prepared', 'completed', 'compensated')) not null, "hold_id" text not null, "hold_receipt_id" text not null, "consume_receipt_id" text null, "order_id" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "company_credit_checkout_pkey" primary key ("id"), constraint "company_credit_checkout_amount_positive" check ("amount" > 0), constraint "company_credit_checkout_generation_positive" check ("generation" >= 1));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_company_credit_checkout_account_id" ON "company_credit_checkout" ("account_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_company_credit_checkout_cart_id" ON "company_credit_checkout" ("cart_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_company_credit_checkout_deleted_at" ON "company_credit_checkout" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`do $$ begin
      if not exists (select 1 from pg_constraint where conname = 'company_credit_account_balance_nonnegative') then
        alter table "company_credit_account" add constraint "company_credit_account_balance_nonnegative" check ("balance" >= 0);
      end if;
      if not exists (select 1 from pg_constraint where conname = 'company_credit_transaction_amount_positive') then
        alter table "company_credit_transaction" add constraint "company_credit_transaction_amount_positive" check ("amount" > 0);
      end if;
    end $$;`);
  }

  override async down(): Promise<void> {
    this.addSql(`do $$ begin
      if exists (select 1 from "company_credit_checkout") then
        raise exception 'company credit checkouts exist; reconcile them before rolling back';
      end if;
    end $$;`);
    this.addSql(`alter table if exists "company_credit_transaction" drop constraint if exists "company_credit_transaction_amount_positive";`);
    this.addSql(`alter table if exists "company_credit_account" drop constraint if exists "company_credit_account_balance_nonnegative";`);
    this.addSql(`drop table if exists "company_credit_checkout" cascade;`);
    this.addSql(`drop table if exists "company_credit_setting" cascade;`);
  }
}
