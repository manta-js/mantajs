import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {readFileSync,readdirSync,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
import path from "node:path";
import {MedusaAppMigrateUp,MedusaAppMigrateGenerate} from "@medusajs/framework/modules-sdk";
import {createMedusaContainer} from "@medusajs/framework/utils";
import {asValue} from "@medusajs/framework/awilix";
import pg from "pg";
/** Factory-only cold archive contract. No generated SQL is applied. */
assert(readFileSync("/proc/self/cgroup","utf8").includes("factory-jobs.slice"));
const require=createRequire(import.meta.url),root=process.cwd(),selected=JSON.parse(process.env.APPROVALS_MODEL_DATABASE!);
const client=new pg.Client({connectionString:selected.url});await client.connect();
const checks:string[]=[];
try{
 const marker=(await client.query("select current_database() as database,token from factory_model_audit_receipt")).rows;
 assert.equal(marker[0].database,selected.database);assert.equal(marker[0].token,selected.marker);
 const modulePath=require.resolve("@mantajs/approvals/modules/approval");assert(modulePath.startsWith(path.join(root,"node_modules/@mantajs/approvals")));
 const migrations=path.join(path.dirname(modulePath),"migrations"),snapshot=path.join(migrations,".snapshot-approval.json");
 const hash=()=>createHash("sha256").update(readFileSync(snapshot)).digest("hex"),snapshotHash=hash();
 assert.equal(snapshotHash,"75f88f79ad085d5c67359a25479ef64f1e2e56085c0311414407c82536f9b1b7");
 const options=()=>{const sharedContainer=createMedusaContainer();sharedContainer.register({logger:asValue({info:console.log,warn:console.warn,error:(msg:unknown)=>{throw Error(String(msg));},debug(){}}),configModule:asValue({featureFlags:{},projectConfig:{workerMode:"server",databaseUrl:selected.url,databaseDriverOptions:{pool:{min:0,max:2}}}})});return {sharedContainer,cwd:root,workerMode:"server" as const,sharedResourcesConfig:{database:{clientUrl:selected.url,pool:{min:0,max:2}}},modulesConfig:{approval:{resolve:modulePath}}};};
 await MedusaAppMigrateUp(options());
 const capture=async()=>({indexes:(await client.query("select tablename,indexname,indexdef from pg_indexes where schemaname='public' order by tablename,indexname")).rows,constraints:(await client.query("select c.relname as table_name,p.conname,p.contype,p.confdeltype,p.confupdtype,pg_get_constraintdef(p.oid,true) as definition from pg_constraint p join pg_class c on c.oid=p.conrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' order by c.relname,p.conname")).rows,columns:(await client.query("select table_name,column_name,data_type,udt_name,column_default,is_nullable,datetime_precision,numeric_precision,numeric_scale from information_schema.columns where table_schema='public' order by table_name,ordinal_position")).rows,journal:(await client.query("select name from mikro_orm_migrations order by name")).rows});
 const before=await capture(),files=readdirSync(migrations).sort();
 for(let iteration=0;iteration<2;iteration++){await MedusaAppMigrateGenerate(["approval"],options());assert.deepEqual(readdirSync(migrations).sort(),files,"Cold native generation must not create a baseline or new migration");assert.equal(hash(),snapshotHash);checks.push(`generate_${iteration+1}_zero_diff`);}
 await MedusaAppMigrateUp(options());assert.deepEqual(await capture(),before,"Native replay/generate must preserve physical SQL and its journal");checks.push("native_replay_preserves_schema");
 for(const name of ["approval_cart_active","approval_resource_active","approval_policy_scope","approval_budget_scope","approval_outbox_retry_idx","approval_reservation_resource","approval_status_resource"])assert(before.indexes.some(row=>row.indexname===name),name);
 for(const name of ["approval_resource_identity_check","approval_status_resource_identity_check","approval_policy_limit_check","approval_policy_version_check","approval_budget_reserved_check","approval_budget_committed_check","approval_reservation_idempotency_key_key","approval_status_cart_id_key"])assert(before.constraints.some(row=>row.conname===name),name);
 for(const name of ["approval_outbox_approval_id_fkey","approval_reservation_budget_id_fkey"]){const fk=before.constraints.find(row=>row.conname===name);assert(fk,name);assert.equal(fk.confdeltype,"a");assert.equal(fk.confupdtype,"a");}
 const next=before.columns.find(row=>row.table_name==="approval_outbox"&&row.column_name==="next_attempt_at");assert.equal(next.udt_name,"timestamptz");assert.equal(next.datetime_precision,6);assert.equal(next.column_default,"now()");
 const numeric=before.columns.filter(row=>(row.table_name==="approval_policy"&&row.column_name==="limit")||(row.table_name==="approval_budget"&&["reserved","committed"].includes(row.column_name)));assert.equal(numeric.length,3);assert(numeric.every(row=>row.udt_name==="numeric"&&row.numeric_precision===null&&row.numeric_scale===null));
 await client.query("begin");
 try{
  const reject=async(sql:string,code:string)=>{await client.query("savepoint expected_rejection");let failure:any;try{await client.query(sql);}catch(error){failure=error;}await client.query("rollback to savepoint expected_rejection");await client.query("release savepoint expected_rejection");assert.equal(failure?.code,code,sql);checks.push("sql_constraint_"+code);};
  const policy=(id:string,limit="0",version=1,currency="eur")=>`insert into approval_policy(id,company_id,buyer_id,currency_code,"limit",version) values('${id}','qa-company','qa-buyer','${currency}',${limit},${version})`;
  await client.query(policy("qa-policy"));await reject(policy("qa-policy-duplicate"),"23505");await reject(policy("qa-policy-negative","-1"),"23514");await reject(policy("qa-policy-zero-version","0",0),"23514");await reject(policy("qa-policy-currency","0",1,"EURO"),"23514");
  await client.query("insert into approval_budget(id,company_id,buyer_id,currency_code,period) values('qa-budget','qa-company','qa-buyer','eur','2026-12-01T00:00:00.000Z')");
  await reject("insert into approval_budget(id,company_id,buyer_id,currency_code,period) values('qa-budget-duplicate','qa-company','qa-buyer','eur','2026-12-01T00:00:00.000Z')","23505");
  await reject("insert into approval_budget(id,company_id,buyer_id,currency_code,period,reserved) values('qa-negative','qa-company','qa-other','eur','period',-1)","23514");
  await reject("insert into approval_budget(id,company_id,buyer_id,currency_code,period,committed) values('qa-negative-committed','qa-company','qa-other','eur','period',-1)","23514");
  await client.query("insert into approval_reservation(id,budget_id,idempotency_key,data) values('qa-reservation','qa-budget','qa-key','{}'::jsonb)");
  await reject("insert into approval_reservation(id,budget_id,idempotency_key,data) values('qa-reservation-duplicate','qa-budget','qa-key','{}'::jsonb)","23505");
  await reject("insert into approval_reservation(id,budget_id,idempotency_key,data) values('qa-orphan','absent-budget','qa-orphan-key','{}'::jsonb)","23503");
  await reject("delete from approval_budget where id='qa-budget'","23503");
  const approval=(id:string,type:string,resource:string,cart:string)=>`insert into approval(id,cart_id,resource_type,resource_id,type,status,created_by,company_id,buyer_id,data) values('${id}',${cart},'${type}','${resource}','admin','pending','qa-customer','qa-company','qa-buyer','{}'::jsonb)`;
  await client.query(approval("qa-cart","cart","same-id","'same-id'"));await client.query(approval("qa-draft","draft_order","same-id","null"));checks.push("same_id_cart_draft_distinct");
  await reject(approval("qa-draft-duplicate","draft_order","same-id","null"),"23505");await reject(approval("qa-draft-fake-cart","draft_order","another-id","'fake-cart'"),"23514");await reject(approval("qa-cart-null","cart","new-id","null"),"23514");await reject(approval("qa-cart-mismatch","cart","different-id","'new-cart'"),"23514");await reject(approval("qa-resource-invalid","invalid","invalid-id","null"),"23514");
  await client.query("insert into approval_status(id,cart_id,resource_type,resource_id,status) values('qa-status',null,'draft_order','draft-status','pending')");await reject("insert into approval_status(id,cart_id,resource_type,resource_id,status) values('qa-status-duplicate',null,'draft_order','draft-status','pending')","23505");
  await reject("insert into approval_outbox(id,event,approval_id,company_id,buyer_id) values('qa-outbox-orphan','approval.pending','absent-request','qa-company','qa-buyer')","23503");
  const created=(await client.query("insert into approval_outbox(id,event,approval_id,company_id,buyer_id) values('qa-event','approval.pending','qa-draft','qa-company','qa-buyer') returning next_attempt_at,pg_typeof(next_attempt_at)::text as type,next_attempt_at=transaction_timestamp() as transaction_default")).rows[0];assert.equal(created.type,"timestamp with time zone");assert.equal(created.transaction_default,true);checks.push("sql_only_next_attempt_now_default");await reject("delete from approval where id='qa-draft'","23503");
 }finally{await client.query("rollback");}
 assert.deepEqual(await capture(),before);writeFileSync(path.join(root,"APPROVAL_CONSTRAINTS.json"),JSON.stringify(before,null,2));
 writeFileSync(path.join(root,"NATIVE_RESULTS.json"),JSON.stringify({status:"passed",module:"approval",modulePath,snapshot_sha256:snapshotHash,archive_native_generation_zero_diff_twice:true,fresh_and_migration_replay:true,custom_constraints_preserved:true,generated_sql_applied:false,checks},null,2));
}finally{await client.end();}
