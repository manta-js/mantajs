import { Migration } from "@medusajs/framework/mikro-orm/migrations";
export class Migration20261029020000 extends Migration {
  async up(): Promise<void> {
    this.addSql(
      `create table consignment_stock_count (id text primary key,operation_key text not null,fingerprint text not null,company_id text not null,stock_location_id text not null,creator_id text not null,snapshot jsonb not null,counted_at timestamptz not null,status text not null default 'draft' check(status in ('draft','to_reconcile','resolved')),validation_started_at timestamptz null,validated_at timestamptz null,validation_actor jsonb null,explanation jsonb null,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),deleted_at timestamptz null); create unique index "IDX_count_key" on consignment_stock_count(operation_key) where deleted_at is null; create index "IDX_count_store" on consignment_stock_count(stock_location_id) where deleted_at is null;`,
    );
    this.addSql(
      `create table consignment_stock_count_line (id text primary key,variant_id text not null,inventory_item_id text not null,expected integer not null check(expected>=0),counted integer not null check(counted>=0),variance integer not null,position integer not null,inventory_snapshot text not null,count_id text not null references consignment_stock_count(id) on delete cascade,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),deleted_at timestamptz null,check(variance=counted-expected)); create unique index "IDX_count_line_variant" on consignment_stock_count_line(count_id,variant_id) where deleted_at is null;`,
    );
    this
      .addSql(`create function consignment_count_facts_immutable() returns trigger language plpgsql as $$ begin
   if (to_jsonb(new)-array['status','validation_started_at','validated_at','validation_actor','explanation','updated_at']) is distinct from (to_jsonb(old)-array['status','validation_started_at','validated_at','validation_actor','explanation','updated_at']) then raise exception 'Count snapshot facts are immutable'; end if;
   if old.validated_at is not null and (new.validated_at is distinct from old.validated_at or new.validation_actor is distinct from old.validation_actor or new.validation_started_at is distinct from old.validation_started_at or new.status='draft') then raise exception 'Count validation facts are immutable'; end if;
   if old.explanation is not null and new.explanation is distinct from old.explanation then raise exception 'Count explanation is immutable'; end if;
   return new; end $$; create trigger count_facts_immutable before update on consignment_stock_count for each row execute function consignment_count_facts_immutable();
   create function consignment_count_lines_immutable() returns trigger language plpgsql as $$ begin raise exception 'Count lines are immutable'; end $$; create trigger count_lines_immutable before update on consignment_stock_count_line for each row execute function consignment_count_lines_immutable();`);
  }
  async down(): Promise<void> {
    this.addSql(
      `drop table consignment_stock_count_line; drop table consignment_stock_count; drop function consignment_count_lines_immutable(); drop function consignment_count_facts_immutable();`,
    );
  }
}
