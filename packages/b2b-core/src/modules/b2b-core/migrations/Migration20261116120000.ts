import { Migration } from "@medusajs/framework/mikro-orm/migrations";

/** Additive: generic Cart purchase hold. No reference to any add-on module. */
export class Migration20261116120000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "b2b_cart_hold" ("id" text not null, "cart_id" text not null, "company_id" text not null, "holder_module" text not null, "holder_ref" text not null, "state" text check ("state" in ('pending', 'committed', 'released')) not null default 'pending', "held_at" timestamptz not null, "committed_at" timestamptz null, "released_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "b2b_cart_hold_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_b2b_cart_hold_cart_id_unique" ON "b2b_cart_hold" ("cart_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_b2b_cart_hold_company_id" ON "b2b_cart_hold" ("company_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_b2b_cart_hold_deleted_at" ON "b2b_cart_hold" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
  }
  override async down(): Promise<void> {
    this.addSql(`drop table if exists "b2b_cart_hold" cascade;`);
  }
}
