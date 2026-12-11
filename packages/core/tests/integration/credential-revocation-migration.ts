import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {readFileSync} from "node:fs";
import {ContainerRegistrationKeys} from "@medusajs/framework/utils";
import {Migration20261211170000} from "../../src/modules/b2b-core/migrations/Migration20261211170000";
/** Real PostgreSQL, isolated namespace only; never updates installed native rows. */
export default async function({container}:any){
 assert.match(readFileSync('/proc/self/cgroup','utf8'),/factory-jobs.slice/);assert.equal(process.env.MANTA_CREDENTIAL_MIGRATION_TEST,'1');
 const db=container.resolve(ContainerRegistrationKeys.PG_CONNECTION),expected=process.env.CREDENTIAL_MIGRATION_DATABASE;assert(expected?.endsWith('_test'));assert.equal((await db.raw('select current_database() as name')).rows[0].name,expected);
 const migration=new Migration20261211170000({}as any,{options:{}}as any);await migration.up();const sql=String(migration.getQueries()[0]);assert.equal(migration.isTransactional(),true);
 await db.transaction(async(trx:any)=>{
  const schema='credential_'+randomUUID().replaceAll('-','');await trx.raw(`create schema "${schema}"`);await trx.raw(`set local search_path to "${schema}"`);
  try{
   await trx.raw(`create table b2b_buyer(id text primary key,company_id text,customer_id text,active boolean,revoked_at timestamptz,deleted_at timestamptz);create table b2b_company_invitation(id text primary key,company_id text,email text,status text,token_issued_at timestamptz,updated_at timestamptz,revoked_at timestamptz,revoked_by text,revoked_by_type text,deleted_at timestamptz)`);
   await trx.raw(sql); // Empty Core may migrate before the native Customer table.
   await trx.raw(`insert into b2b_buyer values ('partial','A','missing',false,'2026-01-02',null)`);await trx.raw('savepoint partial_native');
   await assert.rejects(trx.raw(sql),/Restore the native Customer table/);await trx.raw('rollback to savepoint partial_native');await trx.raw('delete from b2b_buyer');
   await trx.raw(`create table customer(id text primary key,email text,first_name text,has_account boolean,deleted_at timestamptz)`);
   await trx.raw(`insert into customer values ('guest',' Guest@Example.test ','Historical',false,null),('registered','guest@example.test','Other person',true,null);insert into b2b_buyer values ('a','A','guest',false,'2026-01-02',null),('regranted','A','registered',true,'2026-01-03',null),('b','B','guest',false,'2026-01-01',null)`);
   await trx.raw(`insert into b2b_company_invitation(id,company_id,email,status,token_issued_at,updated_at) values ('old','A','guest@example.test','pending','2026-01-01','2025-01-01'),('equal','A','GUEST@example.test ','pending','2026-01-03','2025-01-01'),('fresh','A','guest@example.test','pending','2026-01-04','2025-01-01'),('accepted','A','guest@example.test','accepted','2026-01-01','2025-01-01'),('other-company','B','guest@example.test','pending','2026-01-02','2025-01-01'),('other-recipient','A','other@example.test','pending','2026-01-01','2025-01-01'),('already-revoked','A','guest@example.test','revoked','2026-01-01','2025-01-01'),('deleted','A','guest@example.test','pending','2026-01-01','2025-01-01');update b2b_company_invitation set revoked_at='2026-01-01',revoked_by='historical-user',revoked_by_type='user' where id='already-revoked';update b2b_company_invitation set deleted_at='2026-01-01' where id='deleted'`);
   const state=async()=>({customers:(await trx.raw('select * from customer order by id')).rows,buyers:(await trx.raw('select * from b2b_buyer order by id')).rows,invitations:(await trx.raw('select * from b2b_company_invitation order by id')).rows});
   const before=await state();await trx.raw('savepoint before_migration');await trx.raw(sql);await trx.raw('rollback to savepoint before_migration');assert.deepEqual(await state(),before,'transaction rollback restores the complete prior state');
   await trx.raw(sql);const after=await state();assert.deepEqual(after.customers,before.customers);assert.deepEqual(after.buyers,before.buyers);
   for(const row of after.invitations){const old=before.invitations.find((r:any)=>r.id===row.id);if(['old','equal'].includes(row.id)){assert.equal(row.status,'revoked');assert.equal(new Date(row.revoked_at).toISOString(),'2026-01-03T00:00:00.000Z');assert.equal(row.revoked_by,null);assert.equal(row.revoked_by_type,null);assert.equal(row.updated_at.getTime(),old.updated_at.getTime());assert.equal(row.token_issued_at.getTime(),old.token_issued_at.getTime());}else assert.deepEqual(row,old);}
   await trx.raw(sql);assert.deepEqual(await state(),after,'second application is idempotent');migration.reset();await migration.down();assert.deepEqual(migration.getQueries(),[],'rollback never reopens revoked credentials');
  }finally{await trx.raw('set local search_path to public');await trx.raw(`drop schema "${schema}" cascade`);}
 });
 console.log(JSON.stringify({status:'passed',checks:12,scope:'PG namespace: fresh Core-first, partial-native refusal, cutoff boundary, normalization, deterministic maximum, regranted membership, Company/recipient scope, accepted/deleted history, unchanged identities/timestamps, rollback and idempotence'}));
}
