import { Migration } from "@medusajs/framework/mikro-orm/migrations";
export class Migration20261124010000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "purchase_minimum_version" ("id" text primary key, "policy_key" text not null, "scope" text not null check ("scope" in ('shop','company','cart')), "scope_id" text not null, "company_id" text null, "currency_code" text not null check ("currency_code" ~ '^[a-z]{3}$'), "amount" text null check ("amount" is null or "amount" ~ '^(0|[1-9][0-9]*)([.][0-9]{1,12})?$'), "version" integer not null check ("version" > 0), "reason" text not null, "actor_id" text not null, "request_key" text not null, "fingerprint" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null);`,
    );
    this.addSql(
      `create unique index if not exists "IDX_purchase_minimum_key_version" on "purchase_minimum_version" ("policy_key", "version") where "deleted_at" is null;`,
    );
    this.addSql(
      `create unique index if not exists "IDX_purchase_minimum_request_key" on "purchase_minimum_version" ("request_key") where "deleted_at" is null;`,
    );
    this.addSql(
      `create index if not exists "IDX_purchase_minimum_version_deleted_at" on "purchase_minimum_version" ("deleted_at") where "deleted_at" is null;`,
    );
  }
  override async down(): Promise<void> {
    this.addSql(
      `do $$ begin if exists (select 1 from "purchase_minimum_version" where "deleted_at" is null) then raise exception 'Purchase Rules rollback would destroy merchant audit history. Export and explicitly archive policy data before removal.'; end if; end $$;`,
    );
    this.addSql(`drop table if exists "purchase_minimum_version";`);
  }
}
