import { Migration } from "@medusajs/framework/mikro-orm/migrations";

/** Additive lifecycle, with no invented engagement or delivery dates. Historical public
 * evidence determines negotiation even when the current working revision is a draft. */
export class Migration20261123120000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table "b2b_proposition" add column if not exists "stage" text not null default 'preparation', add column if not exists "engaged_at" timestamptz null;`,
    );
    this.addSql(
      `alter table "b2b_proposition" alter column "customer_id" drop not null;`,
    );
    this.addSql(
      `alter table "b2b_proposition" add constraint "b2b_proposition_stage_check" check ("stage" in ('preparation', 'negotiation', 'ordered', 'closed'));`,
    );
    this.addSql(`update "b2b_proposition" as p set "stage" = case
      when p.status = 'confirmed' then 'ordered'
      when p.status in ('withdrawn', 'customer_rejected', 'merchant_rejected') then 'closed'
      when p.origin = 'customer' or p.published_snapshot is not null or p.status in ('requested', 'published', 'changes_requested')
        or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(p.history) = 'array' then p.history else '[]'::jsonb end) as h where h->>'action' in ('published','requested','changes_requested','customer_rejected','merchant_rejected','confirmed'))
        then 'negotiation' else 'preparation' end;`);
    // Guard bad legacy JSON timestamps per entry: bad data must not block an upgrade.
    this
      .addSql(`do $$ declare p record; h jsonb; candidate timestamptz; first_at timestamptz;
      begin
        for p in select id, history from b2b_proposition loop
          first_at := null;
          for h in select value from jsonb_array_elements(case when jsonb_typeof(p.history) = 'array' then p.history else '[]'::jsonb end) loop
            if h->>'action' in ('published','requested') then
              begin
                candidate := coalesce(h->>'created_at', h->>'at')::timestamptz;
                if candidate is not null and (first_at is null or candidate < first_at) then first_at := candidate; end if;
              exception when invalid_datetime_format or datetime_field_overflow then null;
              end;
            end if;
          end loop;
          update b2b_proposition set engaged_at = first_at where id = p.id and engaged_at is null;
        end loop;
      end $$;`);
    this.addSql(
      `alter table "b2b_proposition" drop constraint if exists "b2b_proposition_follow_up_state_check";`,
    );
    this.addSql(
      `alter table "b2b_proposition" add constraint "b2b_proposition_follow_up_state_check" check ("follow_up_state" in ('inactive', 'open', 'closed'));`,
    );
    this.addSql(
      `alter table "b2b_proposition" alter column "follow_up_state" set default 'inactive';`,
    );
    this.addSql(
      `update "b2b_proposition" set "follow_up_state" = 'inactive', "follow_up_action" = null, "follow_up_due_at" = null, "assignee_user_id" = null where "stage" = 'preparation';`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_b2b_proposition_stage" ON "b2b_proposition" ("stage") WHERE deleted_at IS NULL;`,
    );
  }

  override async down(): Promise<void> {
    // customer_id remains nullable: restoring NOT NULL could destroy valid preparations.
    this.addSql(`drop index if exists "IDX_b2b_proposition_stage";`);
    this.addSql(
      `update "b2b_proposition" set "follow_up_state" = 'open' where "follow_up_state" = 'inactive';`,
    );
    this.addSql(
      `alter table "b2b_proposition" drop constraint if exists "b2b_proposition_follow_up_state_check";`,
    );
    this.addSql(
      `alter table "b2b_proposition" add constraint "b2b_proposition_follow_up_state_check" check ("follow_up_state" in ('open', 'closed'));`,
    );
    this.addSql(
      `alter table "b2b_proposition" alter column "follow_up_state" set default 'open';`,
    );
    this.addSql(
      `alter table "b2b_proposition" drop constraint if exists "b2b_proposition_stage_check";`,
    );
    this.addSql(
      `alter table "b2b_proposition" drop column if exists "stage", drop column if exists "engaged_at";`,
    );
  }
}
