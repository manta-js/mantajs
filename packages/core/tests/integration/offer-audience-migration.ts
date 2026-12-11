import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { getCompanyCommercialContext } from "../../src/lib/commercial-context";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { Migration20261211120000, offerAudienceStateSql } from "../../src/modules/b2b-core/migrations/Migration20261211120000";

/** Factory-only SQL qualification against clones of the installed native
 * schemas. Never changes live offer rows. The separate upgrade recipe must also
 * exercise native price/promotion workflows against an old archive and Store. */
export default async function ({ container }: any) {
  assert(readFileSync("/proc/self/cgroup", "utf8").includes("factory-jobs.slice"));
  assert.equal(process.env.MANTA_OFFER_AUDIENCE_MIGRATION_TEST, "1");
  const expectedDb = process.env.OFFER_AUDIENCE_TEST_DATABASE;
  assert(expectedDb?.endsWith("_test"), "an explicit disposable test database is required");
  const db = container.resolve(ContainerRegistrationKeys.PG_CONNECTION);
  assert.equal((await db.raw("select current_database() as name")).rows[0].name, expectedDb);
  const require = createRequire(join(process.cwd(), "package.json"));
  const { PricingRepository } = require(join(dirname(require.resolve("@medusajs/pricing")), "repositories/pricing.js"));
  const up: string[] = [], down: string[] = [];
  await Migration20261211120000.prototype.up.call({ addSql: (sql: string) => up.push(sql) } as any);
  await Migration20261211120000.prototype.down.call({ addSql: (sql: string) => down.push(sql) } as any);
  await db.transaction(async (trx: any) => {
    const schema = `offer_union_${randomUUID().replaceAll("-", "")}`;
    await trx.raw(`create schema "${schema}"`);
    await trx.raw(`set local search_path to "${schema}"`);
    const run = async (statements: string[]) => { for (const sql of statements) await trx.raw(sql); };
    await run(up);
    assert.equal((await trx.raw("select native_schema_absent from b2b_offer_audience_union_upgrade")).rows[0].native_schema_absent, true);
    await run(down); // Core reverted before native tables exist.
    await trx.raw("savepoint partial_schema");
    await trx.raw("create table price_list (like public.price_list including all)");
    await assert.rejects(run(up), /partial native Pricing\/Promotion schema/);
    await trx.raw("rollback to savepoint partial_schema");
    await run(up); // Real fresh order: Core first, then native table creation.
    for (const table of ["price_list", "price_list_rule", "promotion_rule", "promotion_rule_value", "promotion_promotion_rule", "application_method_target_rules", "application_method_buy_rules", "price", "price_rule"]) {
      await trx.raw(`create table "${table}" (like public."${table}" including all)`);
    }
    await trx.raw("savepoint fresh_write");
    await trx.raw(`insert into price_list(id,title,description,rules_count) values('new','Fresh union','Fresh',1)`);
    await trx.raw(`insert into price_list_rule(id,price_list_id,attribute,value) values('new-rule','new','company_audience','["company:C"]')`);
    await assert.rejects(run(down), /rollback refused/);
    await trx.raw("rollback to savepoint fresh_write");
    await run(down); // Empty new native tables still match the fresh marker.
    await trx.raw(`insert into price_list(id,title,description,status,rules_count) values('list','Legacy','Migration test','active',5)`);
    await trx.raw(`insert into price_list_rule(id,price_list_id,attribute,value) values
      ('direct','list','company_id','["C","A"]'),('group','list','company_group_ids','["resellers"]'),
      ('commerce','list','commerce_type','["b2b"]'),('region','list','region_id','["region"]'),('channel','list','sales_channel_id','["channel"]')`);
    await trx.raw(`insert into promotion_rule(id,attribute,operator) values('direct','company_id','eq'),('group','company_group_ids','in'),('country','country','in')`);
    await trx.raw(`insert into promotion_rule_value(id,promotion_rule_id,value) values('vC','direct','C'),('vA','direct','A'),('vG','group','resellers'),('vF','country','fr')`);
    // Shared general rules: independent union rule per promotion, while the
    // original rule objects stay byte-identical for method/other ownership.
    await trx.raw(`insert into promotion_promotion_rule values('promo','direct'),('promo','group'),('promo','country'),('shared','direct')`);
    await trx.raw(`insert into application_method_target_rules values('method','direct')`);
    await trx.raw(`insert into price(id,price_set_id,price_list_id,currency_code,amount,raw_amount,rules_count) values('price','set','list','eur',100,'{"value":"100","precision":20}',0)`);
    const state = async () => (await trx.raw(offerAudienceStateSql)).rows[0].jsonb_build_object;
    const before = await state();
    await run(up);
    const prices = (await trx.raw(`select attribute,value from price_list_rule where price_list_id='list' and deleted_at is null order by attribute`)).rows;
    assert.deepEqual(prices.map((r: any) => r.attribute), ["commerce_type", "company_audience", "region_id", "sales_channel_id"]);
    assert.deepEqual(new Set(prices.find((r: any) => r.attribute === "company_audience").value), new Set(["company:C", "company:A", "group:resellers"]));
    assert.equal((await trx.raw(`select rules_count from price_list where id='list'`)).rows[0].rules_count, 4);
    const promos = (await trx.raw(`select l.promotion_id,r.attribute,r.operator,array_agg(v.value order by v.value) as targets from promotion_promotion_rule l join promotion_rule r on r.id=l.promotion_rule_id join promotion_rule_value v on v.promotion_rule_id=r.id where r.attribute='company_audience' group by l.promotion_id,r.attribute,r.operator order by l.promotion_id`)).rows;
    assert.equal(promos.length, 2);
    assert.deepEqual(promos[0].targets, ["company:A", "company:C", "group:resellers"]);
    assert.deepEqual(promos[1].targets, ["company:A", "company:C"]);
    assert.equal((await trx.raw(`select count(*)::int as count from promotion_rule where id in ('direct','group') and deleted_at is null`)).rows[0].count, 2);
    assert.equal((await trx.raw(`select count(*)::int as count from application_method_target_rules where application_method_id='method' and promotion_rule_id='direct'`)).rows[0].count, 1);
    const repository = new PricingRepository({ manager: { getKnex: () => trx } });
    const memberships: Record<string, string[]> = { A: ["resellers"], B: ["resellers"], C: [], D: [] };
    const scope = { resolve: () => ({ getCompanyGroupIds: async (id: string) => memberships[id] }) } as any;
    const calculate = async (id: string, changes: object = {}) => repository.calculatePrices({ id: ["set"] }, { context: {
      ...(await getCompanyCommercialContext(scope, id)), currency_code: "eur", region_id: "region", sales_channel_id: "channel", ...changes,
    } });
    for (const id of ["A", "B", "C", "D"]) {
      const prices = await calculate(id);
      assert.deepEqual(prices.map((row: any) => row.id), id === "D" ? [] : ["price"], `actual native Pricing eligibility ${id}`);
    }
    assert.deepEqual(await calculate("C", { region_id: "wrong" }), []);
    assert.deepEqual(await calculate("C", { sales_channel_id: "wrong" }), []);
    assert.deepEqual(await calculate("C", { commerce_type: "b2c", company_audience: undefined }), []);
    memberships.B = [];
    assert.deepEqual(await calculate("B"), [], "actual native price recalculation reflects removed membership");
    await trx.raw("savepoint later_method_edit");
    await trx.raw(`insert into application_method_buy_rules select 'new-method',id from promotion_rule where attribute='company_audience' limit 1`);
    await assert.rejects(run(down), /rollback refused/);
    await trx.raw("rollback to savepoint later_method_edit");
    await trx.raw("savepoint later_edit");
    await trx.raw(`update promotion_rule_value set value='company:later' where promotion_rule_id like 'prorul_union_%'`);
    await assert.rejects(run(down), /rollback refused/);
    await trx.raw("rollback to savepoint later_edit");
    await run(down);
    assert.deepEqual(await state(), before, "unchanged deployment restores exact native targeting and counts");
    await trx.raw("savepoint unsupported_operator");
    await trx.raw(`update promotion_rule set operator='ne' where id='direct'`);
    await assert.rejects(run(up), /operators other than in/);
    await trx.raw("rollback to savepoint unsupported_operator");
    assert.deepEqual(await state(), before, "refused migration has no partial rewrite");
    await trx.raw("savepoint unsupported_array_eq");
    await trx.raw(`update promotion_rule set operator='eq' where id='group'`);
    await assert.rejects(run(up), /operators other than in/);
    await trx.raw("rollback to savepoint unsupported_array_eq");
    await trx.raw(`drop schema "${schema}" cascade`);
  });
  console.log("Company audience native SQL migration: fresh/partial/native-first orders, union, real Pricing, shared owners, rollback, drift refusal and unsupported operator PASS");
}
