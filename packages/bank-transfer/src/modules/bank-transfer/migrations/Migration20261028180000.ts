import { Migration } from "@medusajs/framework/mikro-orm/migrations";
export class Migration20261028180000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists bank_transfer_setting (id text primary key,scope text not null,settings jsonb not null,changed_by text null,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),deleted_at timestamptz null);`,
    );
    this.addSql(
      `create unique index if not exists bank_transfer_setting_scope_unique on bank_transfer_setting(scope) where deleted_at is null;`,
    );
    this.addSql(
      `create table if not exists bank_transfer_proof (id text primary key,resource_type text not null check(resource_type in ('cart','order')),resource_id text not null,customer_id text not null,filename text not null,mime_type text not null,size integer not null,content_base64 text not null,sha256 text not null,commercial_digest text not null,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),deleted_at timestamptz null);`,
    );
    this.addSql(
      `create index if not exists bank_transfer_proof_resource on bank_transfer_proof(resource_type,resource_id) where deleted_at is null;`,
    );
    this.addSql(
      `create table if not exists bank_transfer_submission (id text primary key,order_id text not null,customer_id text not null,settings jsonb not null,status text not null default 'pending' check(status in ('pending','approved','rejected')),committed boolean not null default false,proof_id text null,accepted_at timestamptz null,reviewed_by text null,reviewed_at timestamptz null,review_reason text null,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),deleted_at timestamptz null);`,
    );
    this.addSql(
      `create unique index if not exists bank_transfer_submission_order_unique on bank_transfer_submission(order_id) where deleted_at is null;`,
    );
    this.addSql(
      `create table if not exists bank_transfer_receipt (id text primary key,order_id text not null,request_key text not null,amount numeric not null,raw_amount jsonb not null,currency_code text not null,reference text not null,payment_collection_id text null,payment_id text null,recorded_by text not null,status text not null default 'pending' check(status in ('pending','recorded')),created_at timestamptz not null default now(),updated_at timestamptz not null default now(),deleted_at timestamptz null);`,
    );
    this.addSql(
      `create unique index if not exists bank_transfer_receipt_key_unique on bank_transfer_receipt(request_key) where deleted_at is null;`,
    );
    this.addSql(
      `create table if not exists bank_transfer_intent (id text primary key,cart_id text not null,customer_id text not null,settings jsonb not null,commercial_digest text not null,proof_id text null,order_id text null,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),deleted_at timestamptz null);`,
    );
    this.addSql(
      `create unique index if not exists bank_transfer_intent_cart_unique on bank_transfer_intent(cart_id) where deleted_at is null;`,
    );
    for (const t of [
      "bank_transfer_setting",
      "bank_transfer_proof",
      "bank_transfer_submission",
      "bank_transfer_receipt",
      "bank_transfer_intent",
    ])
      this.addSql(
        `create index if not exists "IDX_${t}_deleted_at" on ${t}(deleted_at) where deleted_at is null;`,
      );
    this.addSql(
      `do $$ begin if to_regclass('b2b_bank_transfer_setting') is not null then insert into bank_transfer_setting(id,scope,settings,changed_by,created_at,updated_at,deleted_at) select id,scope,jsonb_build_object('enabled',coalesce((settings->>'enabled')::boolean,true),'instructions',coalesce(settings->>'instructions',''),'proof_required',coalesce((settings->>'proof_required')::boolean,false)),changed_by,created_at,updated_at,deleted_at from b2b_bank_transfer_setting on conflict do nothing; end if; end $$;`,
    );
    this.addSql(
      `do $$ begin if to_regclass('b2b_bank_transfer_proof') is not null then insert into bank_transfer_proof(id,resource_type,resource_id,customer_id,filename,mime_type,size,content_base64,sha256,commercial_digest,created_at,updated_at,deleted_at) select id,'order',order_id,customer_id,filename,mime_type,size,content_base64,sha256,commercial_digest,created_at,updated_at,deleted_at from b2b_bank_transfer_proof on conflict do nothing; end if; end $$;`,
    );
    this.addSql(
      `do $$ begin if to_regclass('b2b_bank_transfer_submission') is not null then insert into bank_transfer_submission(id,order_id,customer_id,settings,status,committed,proof_id,accepted_at,reviewed_by,reviewed_at,review_reason,created_at,updated_at,deleted_at) select id,order_id,customer_id,settings,status,committed,proof_id,accepted_at,reviewed_by,reviewed_at,review_reason,created_at,updated_at,deleted_at from b2b_bank_transfer_submission on conflict do nothing; end if; end $$;`,
    );
  }
  override async down(): Promise<void> {
    for (const t of [
      "bank_transfer_intent",
      "bank_transfer_receipt",
      "bank_transfer_submission",
      "bank_transfer_proof",
      "bank_transfer_setting",
    ])
      this.addSql(`drop table if exists ${t} cascade;`);
  }
}
