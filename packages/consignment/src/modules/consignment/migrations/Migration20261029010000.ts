import { Migration } from "@medusajs/framework/mikro-orm/migrations";
export class Migration20261029010000 extends Migration {
  async up(): Promise<void> {
    this.addSql(
      `create table "consignment_return" (id text primary key,operation_key text not null,fingerprint text not null,company_id text not null,stock_location_id text not null,creator_id text not null,snapshot jsonb not null,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),deleted_at timestamptz null); create unique index "IDX_return_key" on consignment_return(operation_key) where deleted_at is null;`,
    );
    this.addSql(
      `create table consignment_return_line (id text primary key,variant_id text not null,quantity integer not null check(quantity>0),position integer not null,return_id text not null references consignment_return(id) on delete cascade,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),deleted_at timestamptz null); create unique index "IDX_return_line_variant" on consignment_return_line(return_id,variant_id) where deleted_at is null;`,
    );
    // Existing request IDs, keys, plans, effects and links remain byte-for-byte.
    this.addSql(
      `alter table consignment_logistics_operation alter column request_id drop not null; alter table consignment_logistics_operation add column return_id text null; create unique index "IDX_logistics_return" on consignment_logistics_operation(return_id) where deleted_at is null; alter table consignment_logistics_operation add constraint logistics_exact_owner check ((request_id is not null)::int+(return_id is not null)::int=1);`,
    );
  }
  async down(): Promise<void> {
    this.addSql(
      `delete from consignment_stock_effect where operation_id in (select id from consignment_logistics_operation where return_id is not null); delete from consignment_logistics_operation where return_id is not null; alter table consignment_logistics_operation drop constraint logistics_exact_owner; alter table consignment_logistics_operation drop column return_id; alter table consignment_logistics_operation alter column request_id set not null; drop table consignment_return_line; drop table consignment_return;`,
    );
  }
}
