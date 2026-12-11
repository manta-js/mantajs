import { Migration } from "@medusajs/framework/mikro-orm/migrations";
export class Migration20261211161000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "purchase_rules_settings" ("id" text primary key,"enabled" boolean not null default true,"created_at" timestamptz not null default now(),"updated_at" timestamptz not null default now(),"deleted_at" timestamptz null);`,
    );
    this.addSql(
      `create index if not exists "IDX_purchase_rules_settings_deleted_at" on "purchase_rules_settings" ("deleted_at") where "deleted_at" is null;`,
    );
    this.addSql(
      `create table if not exists "purchase_rule_version" ("id" text primary key, "rule_key" text not null,"name" text not null,"kind" text not null check ("kind" in ('quantity','amount')),"product_id" text null,"currency_code" text null,"audience" text not null check ("audience" in ('default','all_b2b','groups','companies')),"audience_ids" jsonb not null,"value" text null,"version" integer not null check ("version">0),"reason" text not null,"actor_id" text not null,"actor_type" text not null default 'user',"request_key" text not null,"fingerprint" text not null,"created_at" timestamptz not null default now(),"updated_at" timestamptz not null default now(),"deleted_at" timestamptz null,check (("kind"='quantity' and "product_id" is not null and "currency_code" is null) or ("kind"='amount' and "product_id" is null and "currency_code" ~ '^[a-z]{3}$')),check ("value" is null or ("kind"='quantity' and "value" ~ '^[1-9][0-9]*$') or ("kind"='amount' and "value" ~ '^(0|[1-9][0-9]*)([.][0-9]{1,12})?$')));`,
    );
    this.addSql(
      `create unique index if not exists "IDX_purchase_rule_key_version" on "purchase_rule_version" ("rule_key","version") where "deleted_at" is null;`,
    );
    this.addSql(
      `create unique index if not exists "IDX_purchase_rule_request_key" on "purchase_rule_version" ("request_key") where "deleted_at" is null;`,
    );
    this.addSql(
      `create index if not exists "IDX_purchase_rule_version_deleted_at" on "purchase_rule_version" ("deleted_at") where "deleted_at" is null;`,
    );
    this.addSql(
      `create index if not exists "IDX_purchase_rule_quantity_lookup" on "purchase_rule_version" ("kind","product_id","rule_key","version" desc) where "deleted_at" is null;`,
    );
    this.addSql(
      `create index if not exists "IDX_purchase_rule_amount_lookup" on "purchase_rule_version" ("kind","currency_code","rule_key","version" desc) where "deleted_at" is null;`,
    );
  }
  override async down(): Promise<void> {
    this.addSql(
      `do $$ begin if exists(select 1 from "purchase_rule_version") then raise exception 'Purchase Rules rollback would destroy merchant audit history'; end if; end $$;`,
    );
    this.addSql(`drop table if exists "purchase_rule_version";`);
    this.addSql(`drop table if exists "purchase_rules_settings";`);
  }
}
