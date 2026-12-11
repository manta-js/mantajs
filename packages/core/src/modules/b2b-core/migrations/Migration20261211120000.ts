import { Migration } from "@medusajs/framework/mikro-orm/migrations";

/** Snapshot only managed audience rows (including inactive rows), their links,
 * and affected list counts. Other native conditions, prices, budgets and usage
 * are never rewritten. Stable JSON makes rollback refuse any subsequent edit. */
const offerAudienceStateSql = `select jsonb_build_object(
  'price_rules', coalesce((select jsonb_agg(to_jsonb(r) order by r.id) from price_list_rule r where r.attribute in ('company_id','company_group_ids','company_audience')), '[]'::jsonb),
  'price_lists', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'rules_count', p.rules_count) order by p.id) from price_list p where exists (select 1 from price_list_rule r where r.price_list_id=p.id and r.attribute in ('company_id','company_group_ids','company_audience'))), '[]'::jsonb),
  'promotion_rules', coalesce((select jsonb_agg(to_jsonb(r) order by r.id) from promotion_rule r where r.attribute in ('company_id','company_group_ids','company_audience')), '[]'::jsonb),
  'promotion_values', coalesce((select jsonb_agg(to_jsonb(v) order by v.id) from promotion_rule_value v join promotion_rule r on r.id=v.promotion_rule_id where r.attribute in ('company_id','company_group_ids','company_audience')), '[]'::jsonb),
  'method_target_links', coalesce((select jsonb_agg(to_jsonb(l) order by l.application_method_id,l.promotion_rule_id) from application_method_target_rules l join promotion_rule r on r.id=l.promotion_rule_id where r.attribute in ('company_id','company_group_ids','company_audience')), '[]'::jsonb),
  'method_buy_links', coalesce((select jsonb_agg(to_jsonb(l) order by l.application_method_id,l.promotion_rule_id) from application_method_buy_rules l join promotion_rule r on r.id=l.promotion_rule_id where r.attribute in ('company_id','company_group_ids','company_audience')), '[]'::jsonb),
  'promotion_links', coalesce((select jsonb_agg(to_jsonb(l) order by l.promotion_id,l.promotion_rule_id) from promotion_promotion_rule l join promotion_rule r on r.id=l.promotion_rule_id where r.attribute in ('company_id','company_group_ids','company_audience')), '[]'::jsonb)
)`;

const nativeTables = ["price_list", "price_list_rule", "promotion_rule", "promotion_rule_value", "promotion_promotion_rule", "application_method_target_rules", "application_method_buy_rules"];
const allNativeAbsent = nativeTables.map(table => `to_regclass('${table}') is null`).join(" and ");
const allNativePresent = nativeTables.map(table => `to_regclass('${table}') is not null`).join(" and ");
const emptyState = JSON.stringify({ price_rules: [], price_lists: [], promotion_rules: [], promotion_values: [], method_target_links: [], method_buy_links: [], promotion_links: [] });

/** Explicit AND -> OR business correction. Existing native schemas require
 * commercial writes stopped; a completely absent native schema is a recorded
 * fresh install. Scalar company_id eq is equivalent to in; no array eq or
 * negative operator is guessed. Shared promotion rules are detached only from
 * general offer audiences: method buy/target rules and other owners stay unchanged. */
export class Migration20261211120000 extends Migration {
  // Medusa CustomDBMigrator instantiates the first module export. Keep the
  // migration class as the sole export; diagnostics belong to the class itself.
  static readonly audienceStateSql = offerAudienceStateSql;
  override async up(): Promise<void> {
    const statements: string[] = [];
    statements.push(`lock table price_list, price_list_rule, promotion_rule, promotion_rule_value, promotion_promotion_rule, application_method_target_rules, application_method_buy_rules in share row exclusive mode;`);
    statements.push(`do $$ begin
      if exists(select 1 from price_list_rule r where r.deleted_at is null and r.attribute in ('company_id','company_group_ids')
        and (jsonb_typeof(r.value::jsonb) is distinct from 'array' or r.value::jsonb = '[]'::jsonb)) then
        raise exception 'Company audience migration: export and repair empty or non-array legacy price rules before retrying';
      end if;
      if exists(select 1 from price_list_rule r cross join lateral jsonb_array_elements(r.value::jsonb) v where r.deleted_at is null and r.attribute in ('company_id','company_group_ids') and (jsonb_typeof(v) <> 'string' or v #>> '{}' = '')) then
        raise exception 'Company audience migration: legacy price targets must be nonempty strings';
      end if;
      if exists(select 1 from promotion_promotion_rule l join promotion_rule r on r.id=l.promotion_rule_id where r.deleted_at is null and r.attribute in ('company_id','company_group_ids')
        and (not (r.operator='in' or (r.attribute='company_id' and r.operator='eq')) or exists(select 1 from promotion_rule_value v where v.promotion_rule_id=r.id and v.deleted_at is null and v.value = '') or not exists(select 1 from promotion_rule_value v where v.promotion_rule_id=r.id and v.deleted_at is null and v.value <> ''))) then
        raise exception 'Company audience migration: export and repair legacy promotion operators other than in (or scalar company_id eq), or empty targets, before retrying';
      end if;
      if exists(select 1 from price_list_rule where attribute='company_audience') or exists(select 1 from promotion_rule where attribute='company_audience') then
        raise exception 'Company audience migration: company_audience already exists; reconcile the deployment before retrying';
      end if;
    end $$;`);
    statements.push(`insert into b2b_offer_audience_union_upgrade(id,before_state) values(1, (${offerAudienceStateSql}));`);
    statements.push(`insert into price_list_rule(id,price_list_id,attribute,value)
      select 'prule_union_' || md5(r.price_list_id), r.price_list_id, 'company_audience',
        jsonb_agg(distinct (case when r.attribute='company_id' then 'company:' else 'group:' end) || (v #>> '{}'))
      from price_list_rule r cross join lateral jsonb_array_elements(r.value::jsonb) v
      where r.deleted_at is null and r.attribute in ('company_id','company_group_ids') group by r.price_list_id;`);
    statements.push(`update price_list_rule set deleted_at=now(),updated_at=now() where deleted_at is null and attribute in ('company_id','company_group_ids');`);
    // Native Pricing compares matched rules to this denormalized count.
    statements.push(`update price_list p set rules_count=(select count(*) from price_list_rule r where r.price_list_id=p.id and r.deleted_at is null)
      where exists(select 1 from price_list_rule r where r.price_list_id=p.id and r.attribute='company_audience');`);
    statements.push(`insert into promotion_rule(id,attribute,operator)
      select distinct 'prorul_union_' || md5(l.promotion_id), 'company_audience', 'in'
      from promotion_promotion_rule l join promotion_rule r on r.id=l.promotion_rule_id
      where r.deleted_at is null and r.attribute in ('company_id','company_group_ids');`);
    statements.push(`insert into promotion_rule_value(id,promotion_rule_id,value)
      select 'prorulval_union_' || md5(jsonb_build_array(l.promotion_id,r.attribute,v.value)::text),
        'prorul_union_' || md5(l.promotion_id), (case when r.attribute='company_id' then 'company:' else 'group:' end) || v.value
      from promotion_promotion_rule l join promotion_rule r on r.id=l.promotion_rule_id join promotion_rule_value v on v.promotion_rule_id=r.id
      where r.deleted_at is null and v.deleted_at is null and r.attribute in ('company_id','company_group_ids')
      group by l.promotion_id,r.attribute,v.value;`);
    statements.push(`insert into promotion_promotion_rule(promotion_id,promotion_rule_id)
      select distinct l.promotion_id,'prorul_union_' || md5(l.promotion_id)
      from promotion_promotion_rule l join promotion_rule r on r.id=l.promotion_rule_id
      where r.deleted_at is null and r.attribute in ('company_id','company_group_ids');`);
    statements.push(`delete from promotion_promotion_rule l using promotion_rule r where r.id=l.promotion_rule_id and r.deleted_at is null and r.attribute in ('company_id','company_group_ids');`);
    statements.push(`update b2b_offer_audience_union_upgrade set after_state=(${offerAudienceStateSql}) where id=1;`);
    this.addSql(`create table b2b_offer_audience_union_upgrade (id integer primary key check(id=1), before_state jsonb not null, after_state jsonb null, native_schema_absent boolean not null default false);`);
    // Native Medusa migrates plugin modules before Pricing/Promotion on a fresh
    // default install. With every native table absent there can be no legacy
    // offer. Do not mask partial schemas or defer writes to application startup.
    this.addSql(`do $offer_union$ begin
      if ${allNativeAbsent} then
        insert into b2b_offer_audience_union_upgrade(id,before_state,after_state,native_schema_absent)
          values(1,'${emptyState}'::jsonb,'${emptyState}'::jsonb,true);
      elsif not (${allNativePresent}) then
        raise exception 'Company audience migration: partial native Pricing/Promotion schema; finish native migrations before retrying';
      else
        ${statements.join("\n")}
      end if;
    end $offer_union$;`);
  }
  override async down(): Promise<void> {
    const statements: string[] = [];
    statements.push(`lock table price_list, price_list_rule, promotion_rule, promotion_rule_value, promotion_promotion_rule, application_method_target_rules, application_method_buy_rules in share row exclusive mode;`);
    statements.push(`do $$ begin
      if (select after_state from b2b_offer_audience_union_upgrade where id=1) is distinct from (${offerAudienceStateSql}) then
        raise exception 'Company audience rollback refused: audiences changed since migration; export and reconcile commercial targeting before rollback';
      end if;
    end $$;`);
    statements.push(`delete from promotion_promotion_rule l using promotion_rule r where r.id=l.promotion_rule_id and r.attribute='company_audience';`);
    statements.push(`delete from promotion_rule_value v using promotion_rule r where r.id=v.promotion_rule_id and r.attribute='company_audience';`);
    statements.push(`delete from promotion_rule where attribute='company_audience';`);
    statements.push(`insert into promotion_promotion_rule select restored.* from b2b_offer_audience_union_upgrade s cross join lateral jsonb_populate_recordset(null::promotion_promotion_rule, s.before_state->'promotion_links') restored where true on conflict do nothing;`);
    statements.push(`delete from price_list_rule where attribute='company_audience';`);
    statements.push(`update price_list_rule r set deleted_at=restored.deleted_at,updated_at=restored.updated_at
      from b2b_offer_audience_union_upgrade s cross join lateral jsonb_populate_recordset(null::price_list_rule,s.before_state->'price_rules') restored where r.id=restored.id;`);
    statements.push(`update price_list p set rules_count=restored.rules_count from b2b_offer_audience_union_upgrade s cross join lateral jsonb_to_recordset(s.before_state->'price_lists') as restored(id text,rules_count integer) where p.id=restored.id;`);
    this.addSql(`do $offer_union$ begin
      if ${allNativeAbsent} then
        if not coalesce((select native_schema_absent and after_state='${emptyState}'::jsonb from b2b_offer_audience_union_upgrade where id=1),false) then
          raise exception 'Company audience rollback refused: native schema disappeared after a legacy conversion';
        end if;
      elsif not (${allNativePresent}) then
        raise exception 'Company audience rollback refused: partial native Pricing/Promotion schema';
      else
        ${statements.join("\n")}
      end if;
    end $offer_union$;`);
    this.addSql(`drop table b2b_offer_audience_union_upgrade;`);
  }
}
