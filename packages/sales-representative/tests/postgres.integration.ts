import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import pg from "pg";
import SalesRepresentativeService from "../src/modules/sales-representative/service";
import { Migration20261212220000SalesRepresentativeV1 } from "../src/modules/sales-representative/migrations/Migration20261212220000SalesRepresentativeV1";

/** Real PostgreSQL persistence using the public service. The native user relation is
 * a test-owned subset, not a claim of full application/module discovery. */
test("persisted responsibility survives reassignment, retries, deletion and schema replay",async()=>{
  assert(process.env.SALES_TEST_DATABASE_URL,"SALES_TEST_DATABASE_URL must target a disposable Factory PostgreSQL database");
  const client=new pg.Client({connectionString:process.env.SALES_TEST_DATABASE_URL});
  await client.connect();
  const schema=`sales_test_${randomUUID().replaceAll("-","")}`;
  try {
    await client.query(`create schema "${schema}"`);
    await client.query(`set search_path to "${schema}"`);
    await client.query('create table "user"(id text primary key, first_name text,last_name text,email text,deleted_at timestamptz)');
    await client.query('insert into "user"(id,first_name,email) values ($1,$2,$3),($4,$5,$6)',["alice","Alice","alice@example.test","bob","Bob","bob@example.test"]);
    const migration=new Migration20261212220000SalesRepresentativeV1({} as any,{} as any);await migration.up();
    for(const sql of migration.getQueries()) await client.query(String(sql));
    const manager={execute:async(sql:string,values:unknown[]=[])=>{
      let index=0;
      return (await client.query(sql.replaceAll("?",()=>`$${++index}`),values)).rows;
    }};
    const repository={getFreshManager:()=>manager,serialize:async(value:unknown)=>value,transaction:async(work:(tx:typeof manager)=>Promise<unknown>)=>{
      await client.query("begin");
      try {const result=await work(manager);await client.query("commit");return result;}
      catch(error){await client.query("rollback");throw error;}
    }};
    const service=new SalesRepresentativeService({baseRepository:repository} as any);
    assert.equal(await service.getProfile("alice"),null);
    await service.setCompanyRepresentative("company","alice","merchant");
    const input={name:"order.placed",company_id:"company",subject_type:"order",subject_id:"order1",dedupe_key:"order.placed:order1",occurred_at:"2026-12-12T10:00:00Z",actor_id:"buyer",actor_type:"customer"};
    const prepared=await service.prepareOrderValidation(input,"v1",false);
    assert.equal(prepared.state,"prepared");assert.equal(prepared.responsible_user_id,"alice");assert.equal(prepared.actor_id,"buyer");
    await service.setCompanyRepresentative("company","bob","merchant");
    assert.equal((await service.effectiveRepresentatives(["company"])).company[0].user_id,"bob");
    const retry=await service.prepareOrderValidation(input,"v1",true);assert.equal(retry.id,prepared.id);assert.equal(retry.responsible_user_id,"alice");
    await service.commitFact(input.dedupe_key,"order1");
    const committed=await service.prepareOrderValidation(input,"v2",true);assert.equal(committed.id,prepared.id);assert.equal(committed.responsible_user_id,"alice");
    await assert.rejects(()=>service.captureFact({...input,subject_id:"other"}),/reused/);
    await assert.rejects(()=>service.commitFact(input.dedupe_key,"other"),/another resource/);
    const predicate=service.portfolioQuery.orderPredicate("o.id",["alice"]);
    const owned=await manager.execute(`select o.id from (values ('order1'),('order2')) as o(id) where ${predicate.sql}`,predicate.bindings);
    assert.deepEqual(owned,[{id:"order1"}]);
    const second={...input,subject_id:"order2",dedupe_key:"order.placed:order2"};
    const old=await service.prepareOrderValidation(second,"v1",false);assert.equal(old.responsible_user_id,"bob");
    await service.setCompanyRepresentative("company",null,"merchant");
    const replaced=await service.prepareOrderValidation(second,"v2",true);assert.notEqual(replaced.id,old.id);assert.equal(replaced.responsible_user_id,null);
    assert.deepEqual(await service.factsForResources("order",["order2"]),{});
    await service.commitFact(second.dedupe_key,"order2");
    await assert.rejects(()=>service.setCompanyRepresentative("company","missing","merchant"),/not found/);
    await client.query('update "user" set deleted_at=now() where id=$1',["alice"]);
    assert.equal((await service.factsForResources("order",["order1"])).order1[0].responsible_user_id,"alice");
    assert.equal((await manager.execute(`select o.id from (values ('order1')) as o(id) where ${predicate.sql}`,predicate.bindings)).length,1);
    for(const sql of migration.getQueries()) await client.query(String(sql));
    assert.equal((await service.getFactByKey(input.dedupe_key)).responsible_user_id,"alice");
    const rollback=new Migration20261212220000SalesRepresentativeV1({} as any,{} as any);await rollback.down();
    await assert.rejects(()=>client.query(String(rollback.getQueries()[0])),/Export sales responsibility/);
  } finally {
    await client.query("set search_path to public");
    await client.query(`drop schema if exists "${schema}" cascade`);
    await client.end();
  }
});
