import {Migration} from "@medusajs/framework/mikro-orm/migrations";
/** Unpublished V2 compatibility: restore raw only when the old 12-place rounding
 * proves it belongs to that numeric value. Never guess a conflicting balance. */
export class Migration20261213014000ApprovalsExactMoneyV1 extends Migration {
 override async up():Promise<void> {
  for(const [table,column,raw] of [["approval_policy","limit","raw_limit"],["approval_budget","reserved","raw_reserved"],["approval_budget","committed","raw_committed"]]) {
   this.addSql(`alter table "${table}" alter column "${column}" type numeric using "${column}"::numeric;`);
   const exact=`case when length("${raw}"->>'value')<=100 and "${raw}"->>'value' ~ '^[0-9]{1,28}([.][0-9]{1,40})?([eE][+-]?[0-9]{1,2})?$' then ("${raw}"->>'value')::numeric end`;
   this.addSql(`do $$ begin if exists(select 1 from "${table}" where (${exact}) is null) then raise exception 'Approval raw monetary history is malformed; explicit migration required'; end if; if exists(select 1 from "${table}" where (${exact})<0 or (${exact})>=1e28 or scale(trim_scale((${exact})))>20) then raise exception 'Approval exact monetary history exceeds supported bounds; explicit migration required'; end if; if exists(select 1 from "${table}" where (${exact})<>"${column}" and round((${exact}),12)<>"${column}") then raise exception 'Approval raw and numeric history conflict; explicit migration required'; end if; end $$;`);
   this.addSql(`with legacy as materialized(select id,${exact} as exact_value from "${table}") update "${table}" t set "${column}"=trim_scale(l.exact_value),"${raw}"=jsonb_set(t."${raw}",'{value}',to_jsonb(trim_scale(l.exact_value)::text),true) from legacy l where l.id=t.id and l.exact_value>=0 and l.exact_value<1e28 and scale(trim_scale(l.exact_value))<=20 and round(l.exact_value,12)=t."${column}" and l.exact_value<>t."${column}";`);
  }
 }
 override async down():Promise<void> {
  this.addSql(`do $$ begin if exists(select 1 from approval_policy where round("limit",12)<>"limit") or exists(select 1 from approval_budget where round(reserved,12)<>reserved or round(committed,12)<>committed) then raise exception 'Export exact Approval history before a twelve-place downgrade'; end if; end $$;`);
  this.addSql(`alter table approval_policy alter column "limit" type numeric(40,12); alter table approval_budget alter column reserved type numeric(40,12),alter column committed type numeric(40,12);`);
 }
}
