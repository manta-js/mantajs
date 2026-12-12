import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { Migration20261211161000 } from "../src/modules/purchase-rules/migrations/Migration20261211161000";
import { Migration20261212222000 } from "../src/modules/purchase-rules/migrations/Migration20261212222000";
import PurchaseRulesService from "../src/modules/purchase-rules/service";
import { evaluateQuantities, validateCartQuantities, currentRuleVersions } from "../src/lib/lists-runtime";
import { resolveRule } from "../src/lib/rule-lists";
import { evaluateMinimum } from "../src/lib/policy";

/** PostgreSQL schema/migration and service SQL proof. Native product lookup is a
 * fixture; this is deliberately not a full Medusa bootstrap claim. */
test("legacy product rules migrate without fanout and enforce each variant's lot",async()=>{
  assert(process.env.PURCHASE_RULES_TEST_DATABASE_URL,"PURCHASE_RULES_TEST_DATABASE_URL must target disposable Factory PostgreSQL");
  const client=new pg.Client({connectionString:process.env.PURCHASE_RULES_TEST_DATABASE_URL});
  await client.connect();
  const schema=`purchase_test_${randomUUID().replaceAll("-","")}`;
  try {
    await client.query(`create schema "${schema}"`);await client.query(`set search_path to "${schema}"`);
    const oldMigration=new Migration20261211161000({} as any,{} as any);await oldMigration.up();
    for(const sql of oldMigration.getQueries()) await client.query(String(sql));
    await client.query(`insert into purchase_rule_version(id,rule_key,name,kind,product_id,currency_code,audience,audience_ids,value,version,reason,actor_id,request_key,fingerprint) values
      ('old_quantity','product_lot','Legacy product rule','quantity','product',null,'all_b2b','{"ids":[]}', '4',1,'historic reason','merchant','old_request','unchanged_fingerprint'),
      ('old_amount','amount','Legacy amount rule','amount',null,'eur','all_b2b','{"ids":[]}', '150',1,'historic amount reason','merchant','old_amount_request','unchanged_amount_fingerprint')`);
    const before=(await client.query('select * from purchase_rule_version order by id')).rows;
    const migration=new Migration20261212222000({} as any,{} as any);await migration.up();
    await client.query("begin");
    try {for(const sql of migration.getQueries()) await client.query(String(sql));await client.query("commit");}
    catch(error){await client.query("rollback");throw error;}
    const after=(await client.query('select * from purchase_rule_version order by id')).rows;
    assert.equal(after.length,before.length);
    assert(after.every(row=>row.variant_id===null));
    assert.deepEqual(after.map(({variant_id,...legacy})=>legacy),before);
    const manager={execute:async(sql:string,params:unknown[]=[])=>{let i=0;return (await client.query(sql.replaceAll("?",()=>`$${++i}`),params)).rows;}};
    const service=new PurchaseRulesService({baseRepository:{getFreshManager:()=>manager}} as any);
    const container:any={resolve:(name:string)=>{
      if(name==="purchase_rules")return {listCurrentRules:(filter:any)=>service.listCurrentRules(filter),listPurchaseRulesSettings:async()=>[]};
      if(name==="b2b_core")return {getCompanyGroupIds:async()=>[]};
      if(name==="query")return {graph:async({filters}:any)=>({data:filters.id.map((id:string)=>({id,product_id:"product"}))})};
      throw new Error(`Unexpected dependency ${name}`);
    }};
    const result=await evaluateQuantities(container,"company",[{variant_id:"va",quantity:4},{variant_id:"vb",quantity:8}]);
    assert(result.every(row=>row.allowed));assert.deepEqual(result.map(row=>row.quantity_multiple),[4,4]);
    await assert.rejects(()=>validateCartQuantities(container,"company",[{variant_id:"va",quantity:2},{variant_id:"vb",quantity:2}]),/Variant va.*multiple of 4/);
    await client.query(`insert into purchase_rule_version(id,rule_key,name,kind,product_id,variant_id,currency_code,audience,audience_ids,value,version,reason,actor_id,request_key,fingerprint) values ('specific','specific','Variant lot','quantity','product','va',null,'all_b2b','{"ids":[]}','2',1,'specific reason','merchant','variant_request','variant_fingerprint')`);
    const specific=await evaluateQuantities(container,"company",[{variant_id:"va",quantity:6},{variant_id:"vb",quantity:4}]);
    assert(specific.every(row=>row.allowed));assert.deepEqual(specific.map(row=>row.quantity_multiple),[2,4]);
    const amount=resolveRule({company_id:"company",group_ids:[],kind:"amount",currency_code:"eur"},await currentRuleVersions(container,{kind:"amount",currency_code:"eur"}));
    assert.equal(amount.value,"150");
    assert.equal(evaluateMinimum({currency_code:"eur",company_id:"company",cart_id:"cart",merchandise_amount:"100",lists:[{amount:amount.value,version:1}]}).missing_amount,"50");
    await assert.rejects(()=>client.query("update purchase_rule_version set variant_id='va' where id='old_amount'"),/purchase_rule_variant_quantity_only/);
    const rollback=new Migration20261212222000({} as any,{} as any);await rollback.down();
    await assert.rejects(()=>client.query(String(rollback.getQueries()[0])),/erase variant rule identity/);
  } finally {
    await client.query("set search_path to public");await client.query(`drop schema if exists "${schema}" cascade`);await client.end();
  }
});
