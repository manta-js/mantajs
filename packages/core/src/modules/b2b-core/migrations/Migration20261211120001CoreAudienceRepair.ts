import { Migration } from "@medusajs/framework/mikro-orm/migrations";
import { Migration20261211120000 } from "./Migration20261211120000";

/** The shared native migration journal cannot distinguish the two historical
 * 11120000 names. Preserve both identities; recover by physical evidence only.
 * A valid historical snapshot may predate later commercial writes. */
export class Migration20261211120001CoreAudienceRepair extends Migration {
  override isTransactional(): boolean { return true; }
  override async up(): Promise<void> {
    const original: string[] = [];
    await Migration20261211120000.prototype.up.call({ addSql: (sql: string) => original.push(sql) } as unknown as Migration20261211120000);
    const execute = original.map((sql, index) => {
      const quote = `$core_original_${index}$`;
      if (sql.includes(quote)) throw Error("Unexpected audience migration SQL delimiter");
      return `execute ${quote}${sql}${quote};`;
    }).join("\n");
    this.addSql(`do $core_audience_repair$
    declare snapshot record; key text;
    begin
      if to_regclass('b2b_offer_audience_union_upgrade') is not null then
        if (select relkind from pg_class where oid=to_regclass('b2b_offer_audience_union_upgrade'))<>'r' then raise exception 'Core audience repair refused: snapshot is not a physical table'; end if;
        if exists (
          select 1 from (values ('id','int4',true), ('before_state','jsonb',true),
            ('after_state','jsonb',false), ('native_schema_absent','bool',true)) required(name,typ,not_null)
          left join pg_attribute a on a.attrelid=to_regclass('b2b_offer_audience_union_upgrade') and a.attname=required.name and not a.attisdropped
          left join pg_type t on t.oid=a.atttypid
          where a.attname is null or t.typname<>required.typ or a.attnotnull<>required.not_null
        ) then raise exception 'Core audience repair refused: incomplete snapshot schema; export and reconcile before retrying'; end if;
        if not exists (select 1 from pg_constraint c where c.conrelid=to_regclass('b2b_offer_audience_union_upgrade') and c.contype='p' and c.convalidated
          and c.conkey=array[(select attnum from pg_attribute where attrelid=c.conrelid and attname='id')]::smallint[])
          or not exists (select 1 from pg_constraint c where c.conrelid=to_regclass('b2b_offer_audience_union_upgrade') and c.contype='c' and c.convalidated
            and regexp_replace(lower(pg_get_expr(c.conbin,c.conrelid)),'[[:space:]()]','','g')='id=1') then
          raise exception 'Core audience repair refused: incomplete snapshot constraints';
        end if;
        if (select count(*) from b2b_offer_audience_union_upgrade)<>1 then
          raise exception 'Core audience repair refused: incomplete snapshot rows; export and reconcile before retrying';
        end if;
        select * into snapshot from b2b_offer_audience_union_upgrade;
        if snapshot.id<>1 or jsonb_typeof(snapshot.before_state) is distinct from 'object'
          or jsonb_typeof(snapshot.after_state) is distinct from 'object' then
          raise exception 'Core audience repair refused: incomplete snapshot state; export and reconcile before retrying';
        end if;
        foreach key in array array['price_rules','price_lists','promotion_rules','promotion_values','method_target_links','method_buy_links','promotion_links'] loop
          if jsonb_typeof(snapshot.before_state->key) is distinct from 'array'
            or jsonb_typeof(snapshot.after_state->key) is distinct from 'array'
            or (snapshot.native_schema_absent and (snapshot.before_state->key<>'[]'::jsonb or snapshot.after_state->key<>'[]'::jsonb)) then
            raise exception 'Core audience repair refused: incomplete snapshot content; export and reconcile before retrying';
          end if;
        end loop;
        return;
      end if;
      ${execute}
    end $core_audience_repair$;`);
  }
  override async down(): Promise<void> {
    // Repair owns no historical schema: the original migration keeps rollback
    // and drift checks. Never remove another deployment's audience snapshot.
  }
}
