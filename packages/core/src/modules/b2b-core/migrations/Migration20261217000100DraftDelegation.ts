import { Migration } from "@medusajs/framework/mikro-orm/migrations";
// Independent of extension tables so a missing owner cannot unlock a shared draft.
export class Migration20261217000100DraftDelegation extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      "create table b2b_draft_delegation (draft_order_id text primary key, owner text not null, reference text not null, unique(owner,reference))",
    );
  }
  override async down(): Promise<void> {
    this.addSql(
      "do $$ begin if exists(select 1 from b2b_draft_delegation) then raise exception 'Delegated drafts remain'; end if; end $$",
    );
    this.addSql("drop table b2b_draft_delegation");
  }
}
