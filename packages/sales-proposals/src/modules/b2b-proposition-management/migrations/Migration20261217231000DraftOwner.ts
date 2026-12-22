import { Migration } from "@medusajs/framework/mikro-orm/migrations";

/** Register ownership in the same transaction as the offer. A removed plugin
 * must never turn a shared draft back into an unguarded private order. */
export class Migration20261217231000DraftOwner extends Migration {
  override async up(): Promise<void> {
    this
      .addSql(`create or replace function b2b_proposal_bind_draft() returns trigger
      language plpgsql as $$
      begin
        if tg_op = 'UPDATE' and (old.id is distinct from new.id or old.draft_order_id is distinct from new.draft_order_id) then
          raise exception 'A delegated proposal cannot switch draft';
        end if;
        insert into b2b_draft_delegation (draft_order_id, owner, reference)
          values (new.draft_order_id, 'sales_proposals', new.id)
          on conflict (draft_order_id) do nothing;
        if not exists (select 1 from b2b_draft_delegation
          where draft_order_id = new.draft_order_id and owner = 'sales_proposals' and reference = new.id) then
          raise exception 'Conflicting draft delegation';
        end if;
        return new;
      end $$;`);
    this
      .addSql(`create trigger b2b_proposal_delegate after insert or update of draft_order_id, id
      on b2b_proposition for each row execute function b2b_proposal_bind_draft();`);
    this
      .addSql(`insert into b2b_draft_delegation (draft_order_id, owner, reference)
      select draft_order_id, 'sales_proposals', id from b2b_proposition where true
      on conflict (draft_order_id) do nothing;`);
    this.addSql(`do $$ begin
      if exists (select 1 from b2b_proposition p where not exists (
        select 1 from b2b_draft_delegation d where d.draft_order_id=p.draft_order_id
        and d.owner='sales_proposals' and d.reference=p.id))
      then raise exception 'Conflicting historical draft delegation'; end if;
    end $$;`);
  }
  override async down(): Promise<void> {
    this.addSql(
      "drop trigger if exists b2b_proposal_delegate on b2b_proposition;",
    );
    this.addSql("drop function if exists b2b_proposal_bind_draft();");
  }
}
