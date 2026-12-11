import { Migration } from "@medusajs/framework/mikro-orm/migrations";
/** Preserve every existing User audit and fingerprint while adding native key attribution. */
export class Migration20261124020000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table "purchase_minimum_version" add column if not exists "actor_type" text not null default 'user' check ("actor_type" in ('user', 'api-key'));`,
    );
  }
  override async down(): Promise<void> {
    this.addSql(
      `do $$ begin if exists (select 1 from "purchase_minimum_version" where "actor_type" = 'api-key') then raise exception 'Cannot remove API-key audit attribution. Archive these policy versions explicitly before rollback.'; end if; end $$;`,
    );
    this.addSql(
      `alter table "purchase_minimum_version" drop column if exists "actor_type";`,
    );
  }
}
