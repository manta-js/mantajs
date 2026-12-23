import { Migration } from "@medusajs/framework/mikro-orm/migrations";
export class Migration20261212220001 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `do $$ begin if to_regclass('approval') is not null and not exists(select 1 from information_schema.columns where table_schema=current_schema() and table_name='approval' and column_name='data') then raise exception 'Existing upstream Approval data requires explicit Company membership migration'; end if; end $$;`,
    );
    this.addSql(
      `create table if not exists approval(id text primary key,cart_id text not null,type text not null check(type in ('admin','sales_manager')),status text not null check(status in ('pending','approved','rejected','invalidated')),created_by text not null,handled_by text null,company_id text not null,buyer_id text not null,consumed_order_id text null,data jsonb not null,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),deleted_at timestamptz null);`,
    );
    this.addSql(
      `create index if not exists approval_deleted_at on approval(deleted_at) where deleted_at is null;`,
    );
    this.addSql(
      `create table if not exists approval_status(id text primary key,cart_id text not null unique,status text not null check(status in ('pending','approved','rejected','invalidated')),created_at timestamptz not null default now(),updated_at timestamptz not null default now(),deleted_at timestamptz null);`,
    );
    this.addSql(
      `create index if not exists approval_status_deleted_at on approval_status(deleted_at) where deleted_at is null;`,
    );
    this.addSql(
      `create table if not exists approval_settings(id text primary key,company_id text not null,requires_admin_approval boolean not null default false,requires_sales_manager_approval boolean not null default false,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),deleted_at timestamptz null);`,
    );
    this.addSql(
      `create index if not exists approval_settings_deleted_at on approval_settings(deleted_at) where deleted_at is null;`,
    );
    this.addSql(
      `create table if not exists approval_policy(id text primary key,company_id text not null,buyer_id text not null,currency_code text not null check(currency_code ~ '^[a-z]{3}$'),mode text not null default 'unlimited' check(mode in ('unlimited','always','per_order','monthly')),"limit" numeric(40,12) not null default 0 check("limit">=0),raw_limit jsonb not null default '{"value":"0","precision":20}',version integer not null default 1 check(version>0),created_at timestamptz not null default now(),updated_at timestamptz not null default now(),deleted_at timestamptz null);`,
    );
    this.addSql(
      `create index if not exists approval_policy_deleted_at on approval_policy(deleted_at) where deleted_at is null;`,
    );
    this.addSql(
      `create table if not exists approval_budget(id text primary key,company_id text not null,buyer_id text not null,currency_code text not null check(currency_code ~ '^[a-z]{3}$'),period text not null,reserved numeric(40,12) not null default 0 check(reserved>=0),committed numeric(40,12) not null default 0 check(committed>=0),raw_reserved jsonb not null default '{"value":"0","precision":20}',raw_committed jsonb not null default '{"value":"0","precision":20}',created_at timestamptz not null default now(),updated_at timestamptz not null default now(),deleted_at timestamptz null);`,
    );
    this.addSql(
      `create index if not exists approval_budget_deleted_at on approval_budget(deleted_at) where deleted_at is null;`,
    );
    this.addSql(
      `create table if not exists approval_reservation(id text primary key,budget_id text not null references approval_budget(id),idempotency_key text not null unique,data jsonb not null,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),deleted_at timestamptz null);`,
    );
    this.addSql(
      `create index if not exists approval_reservation_deleted_at on approval_reservation(deleted_at) where deleted_at is null;`,
    );
    this.addSql(
      `create table if not exists approval_outbox(id text primary key,event text not null,approval_id text not null references approval(id),company_id text not null,buyer_id text not null,status text not null default 'pending' check(status in ('pending','sent')),created_at timestamptz not null default now(),updated_at timestamptz not null default now(),deleted_at timestamptz null);`,
    );
    this.addSql(
      `create index if not exists approval_outbox_deleted_at on approval_outbox(deleted_at) where deleted_at is null;`,
    );
    this.addSql(
      `create unique index if not exists approval_policy_scope on approval_policy(company_id,buyer_id) where deleted_at is null;`,
    );
    this.addSql(
      `create unique index if not exists approval_budget_scope on approval_budget(company_id,buyer_id,currency_code,period) where deleted_at is null;`,
    );
    this.addSql(
      `create unique index if not exists approval_cart_active on approval(cart_id) where status in ('pending','approved') and consumed_order_id is null and deleted_at is null;`,
    );
  }
  override async down(): Promise<void> {
    this.addSql(
      `do $$ begin if exists(select 1 from approval) or exists(select 1 from approval_budget where reserved<>0 or committed<>0) then raise exception 'Export and explicitly migrate Approval history before rollback'; end if; end $$;`,
    );
    this.addSql(
      `drop table if exists approval_outbox,approval_reservation,approval_budget,approval_policy,approval_settings,approval_status,approval;`,
    );
  }
}
