import { Migration } from "@medusajs/framework/mikro-orm/migrations";

/**
 * Consolidated schema of the reconciled company credit ledger, plus `hold_id`
 * so a release or consumption always targets one exact hold.
 */
export class Migration20261211120000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`create table if not exists "company_credit_account" ("id" text not null, "company_id" text not null, "currency_code" text not null, "balance" numeric not null default 0, "metadata" jsonb null, "raw_balance" jsonb not null default '{"value":"0","precision":20}', "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "company_credit_account_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_company_credit_account_company_id_currency_code_unique" ON "company_credit_account" ("company_id", "currency_code") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_company_credit_account_company_id" ON "company_credit_account" ("company_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_company_credit_account_deleted_at" ON "company_credit_account" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "company_credit_transaction" ("id" text not null, "type" text check ("type" in ('credit', 'debit', 'hold', 'hold_release')) not null, "amount" numeric not null, "description" text null, "reference_id" text null, "reference_type" text null, "hold_id" text null, "created_by" text null, "account_id" text not null, "raw_amount" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "company_credit_transaction_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_company_credit_transaction_account_id" ON "company_credit_transaction" ("account_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_company_credit_transaction_hold_id" ON "company_credit_transaction" ("hold_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_company_credit_transaction_reference_type_reference_id" ON "company_credit_transaction" ("reference_type", "reference_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_company_credit_transaction_deleted_at" ON "company_credit_transaction" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`alter table if exists "company_credit_transaction" add constraint "company_credit_transaction_account_id_foreign" foreign key ("account_id") references "company_credit_account" ("id") on update cascade;`);

    this.addSql(`create table if not exists "company_credit_ledger_receipt" ("id" text not null, "account_id" text not null, "request_hash" text not null, "transaction_ids" text[] not null, "compensated_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "company_credit_ledger_receipt_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_company_credit_ledger_receipt_deleted_at" ON "company_credit_ledger_receipt" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    // A credit journal is financial history: refuse to drop it while it holds rows.
    this.addSql(`do $$ begin
      if exists (select 1 from "company_credit_transaction") or exists (select 1 from "company_credit_ledger_receipt") then
        raise exception 'company credit journal is not empty; export and reconcile it before rolling back';
      end if;
    end $$;`);
    this.addSql(`drop table if exists "company_credit_ledger_receipt" cascade;`);
    this.addSql(`drop table if exists "company_credit_transaction" cascade;`);
    this.addSql(`drop table if exists "company_credit_account" cascade;`);
  }
}
