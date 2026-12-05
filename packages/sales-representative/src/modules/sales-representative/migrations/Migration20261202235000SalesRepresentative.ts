import { Migration } from "@medusajs/framework/mikro-orm/migrations";
export class Migration20261202235000SalesRepresentative extends Migration {
  override async up(): Promise<void> {
    const timestamps =
      '"created_at" timestamptz not null default now(),"updated_at" timestamptz not null default now(),"deleted_at" timestamptz null';
    this.addSql(
      `create table if not exists sales_profile(id text primary key,user_id text not null,mode text not null default 'open' check(mode in ('open','restricted')),active boolean not null default true,${timestamps});`,
    );
    this.addSql(
      `create table if not exists sales_assignment(id text primary key,user_id text not null,company_id text not null,${timestamps});`,
    );
    this.addSql(
      `create table if not exists sales_group_assignment(id text primary key,user_id text not null,company_group_id text not null,${timestamps});`,
    );
    this.addSql(
      `create table if not exists sales_setting(id text primary key,assignment_mode text not null default 'multiple' check(assignment_mode in ('multiple','single')),version integer not null default 1,${timestamps});`,
    );
    this.addSql(
      `create table if not exists sales_fact(id text primary key,state text not null default 'committed' check(state in ('prepared','committed')),committed_at timestamptz null,name text not null,company_id text not null,subject_type text not null,subject_id text not null,dedupe_key text not null,occurred_at timestamptz not null,representatives jsonb not null,responsible_user_id text null,actor_id text null,actor_type text null,source_type text null,source_id text null,currency_code text null,amount text null,payload jsonb not null default '{}',${timestamps});`,
    );
    this.addSql(
      `create table if not exists sales_audit(id text primary key,action text not null,actor_id text not null,subject_type text not null,subject_id text not null,payload jsonb not null default '{}',${timestamps});`,
    );
    for (const [name, table, columns] of [
      ["sales_profile_user", "sales_profile", "user_id"],
      ["sales_assignment_pair", "sales_assignment", "user_id,company_id"],
      [
        "sales_group_assignment_pair",
        "sales_group_assignment",
        "user_id,company_group_id",
      ],
      ["sales_fact_dedupe", "sales_fact", "dedupe_key"],
    ])
      this.addSql(
        `create unique index if not exists "IDX_${name}" on ${table}(${columns}) where deleted_at is null;`,
      );
    for (const [name, table, columns] of [
      ["sales_assignment_company", "sales_assignment", "company_id,user_id"],
      [
        "sales_group_assignment_group",
        "sales_group_assignment",
        "company_group_id,user_id",
      ],
      ["sales_fact_company_date", "sales_fact", "company_id,occurred_at"],
      ["sales_fact_date", "sales_fact", "occurred_at"],
    ])
      this.addSql(
        `create index if not exists "IDX_${name}" on ${table}(${columns}) where deleted_at is null;`,
      );
  }
  override async down(): Promise<void> {
    this.addSql(
      `do $$ begin if exists(select 1 from sales_fact) or exists(select 1 from sales_audit) or exists(select 1 from sales_profile) then raise exception 'Sales Representative rollback would remove access restrictions or commercial history. Archive data and explicitly remove restricted identities before rollback.'; end if; end $$;`,
    );
    for (const table of [
      "sales_audit",
      "sales_fact",
      "sales_setting",
      "sales_group_assignment",
      "sales_assignment",
      "sales_profile",
    ])
      this.addSql(`drop table if exists ${table};`);
  }
}
