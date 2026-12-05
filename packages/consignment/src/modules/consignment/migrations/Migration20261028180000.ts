import { Migration } from "@medusajs/framework/mikro-orm/migrations";
export class Migration20261028180000 extends Migration {
  async up(): Promise<void> {
    this.addSql(
      `create table if not exists "consignment_logistics_operation" ("id" text not null, "operation_key" text not null, "request_id" text not null, "actor_id" text not null, "plan" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "consignment_logistics_operation_pkey" primary key ("id"));`,
    );
    this.addSql(
      `create unique index if not exists "IDX_logistics_operation_key" on "consignment_logistics_operation" ("operation_key") where deleted_at is null; create unique index if not exists "IDX_logistics_request" on "consignment_logistics_operation" ("request_id") where deleted_at is null;`,
    );
    this.addSql(
      `create table if not exists "consignment_stock_effect" ("id" text not null, "effect_key" text not null, "operation_id" text not null, "evidence" jsonb not null, "applied" boolean not null default false, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "consignment_stock_effect_pkey" primary key ("id"));`,
    );
    this.addSql(
      `create unique index if not exists "IDX_stock_effect_key" on "consignment_stock_effect" ("effect_key") where deleted_at is null;`,
    );
    // Own-table guard covers cancellation even after interrupted preparation.
    this.addSql(
      `CREATE FUNCTION consignment_guard_logistics_cancel() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.status='cancelled' AND EXISTS (SELECT 1 FROM consignment_logistics_operation WHERE request_id=NEW.id AND deleted_at IS NULL) THEN RAISE EXCEPTION 'Cancellation is forbidden after logistics has begun'; END IF; RETURN NEW; END $$; CREATE TRIGGER consignment_logistics_cancel BEFORE UPDATE ON consignment_request FOR EACH ROW EXECUTE FUNCTION consignment_guard_logistics_cancel();`,
    );
  }
  async down(): Promise<void> {
    this.addSql(
      `DROP TRIGGER IF EXISTS consignment_logistics_cancel ON consignment_request; DROP FUNCTION IF EXISTS consignment_guard_logistics_cancel(); DROP TABLE IF EXISTS consignment_stock_effect; DROP TABLE IF EXISTS consignment_logistics_operation;`,
    );
  }
}
