import { Migration } from "@medusajs/framework/mikro-orm/migrations";

/** Add a terminal RFQ decision without rewriting existing decisions or evidence. */
export class Migration20261205120000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table "b2b_proposition" drop constraint if exists "b2b_proposition_status_check";`,
    );
    this.addSql(
      `alter table "b2b_proposition" add constraint "b2b_proposition_status_check" check ("status" in ('draft','requested','published','changes_requested','confirmed','withdrawn','customer_rejected','merchant_rejected','cancelled'));`,
    );
  }
  override async down(): Promise<void> {
    // Refuse a lossy rollback rather than rewriting the cancellation history.
    this.addSql(
      `do $$ begin if exists (select 1 from "b2b_proposition" where "status" = 'cancelled') then raise exception 'Cannot roll back while cancelled quote requests exist'; end if; end $$;`,
    );
    this.addSql(
      `alter table "b2b_proposition" drop constraint if exists "b2b_proposition_status_check";`,
    );
    this.addSql(
      `alter table "b2b_proposition" add constraint "b2b_proposition_status_check" check ("status" in ('draft','requested','published','changes_requested','confirmed','withdrawn','customer_rejected','merchant_rejected'));`,
    );
  }
}
