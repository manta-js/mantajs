import { Migration } from "@medusajs/framework/mikro-orm/migrations";
export class Migration20261209090000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`create table "b2b_admission_request" ("id" text primary key, "customer_id" text not null, "fingerprint" text not null, "status" text not null default 'pending' check (status in ('pending','approved','rejected')), "payload" jsonb not null, "company_id" text null references b2b_company(id) on delete restrict, "reviewed_by" text null, "reviewed_at" timestamptz null, "reason" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null);`);
    this.addSql(`create unique index "IDX_b2b_admission_request_fingerprint_unique" on "b2b_admission_request" (fingerprint) where status = 'pending' and deleted_at is null;`);
    this.addSql(`create index "IDX_b2b_admission_request_customer_id" on "b2b_admission_request" (customer_id) where deleted_at is null;`);
    this.addSql(`create index "IDX_b2b_admission_request_fingerprint" on "b2b_admission_request" (fingerprint) where deleted_at is null;`);
    this.addSql(`create index "IDX_b2b_admission_request_deleted_at" on "b2b_admission_request" (deleted_at) where deleted_at is null;`);
    this.addSql(`create table "b2b_company_invitation" ("id" text primary key, "company_id" text not null references b2b_company(id) on delete restrict, "email" text not null, "token_hash" text not null, "status" text not null default 'pending' check (status in ('pending','accepted','revoked','expired')), "expires_at" timestamptz not null, "created_by" text not null, "accepted_customer_id" text null, "accepted_at" timestamptz null, "delivery_status" text not null default 'not_sent' check (delivery_status in ('not_sent','sent','failed')), "delivery_attempts" integer not null default 0, "delivery_error" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null);`);
    this.addSql(`create index "IDX_b2b_company_invitation_company_id" on "b2b_company_invitation" (company_id) where deleted_at is null;`);
    this.addSql(`create unique index "IDX_b2b_company_invitation_token_hash_unique" on "b2b_company_invitation" (token_hash) where deleted_at is null;`);
    this.addSql(`create index "IDX_b2b_company_invitation_deleted_at" on "b2b_company_invitation" (deleted_at) where deleted_at is null;`);
    this.addSql(`create table "b2b_admission_setting" ("id" text primary key, "enabled" boolean not null default false, "accept_url" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null);`);
    this.addSql(`create index "IDX_b2b_admission_setting_deleted_at" on "b2b_admission_setting" (deleted_at) where deleted_at is null;`);
  }
  override async down(): Promise<void> {
    // Never silently erase pending reviews or membership attribution on rollback.
    this.addSql(`do $$ begin if exists(select 1 from b2b_admission_request) or exists(select 1 from b2b_company_invitation) then raise exception 'Export and explicitly migrate admission/invitation records before rollback'; end if; end $$;`);
    this.addSql(`drop table "b2b_company_invitation"; drop table "b2b_admission_request"; drop table "b2b_admission_setting";`);
  }
}
