import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync,readdirSync,writeFileSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { MedusaAppMigrateUp,MedusaAppMigrateGenerate } from "@medusajs/framework/modules-sdk";
import { createMedusaContainer } from "@medusajs/framework/utils";
import { asValue } from "@medusajs/framework/awilix";
import pg from "pg";

/** Cold physical archives, owned PG, migration assets only. Synthetic rows below
 * prove storage preservation; they do not qualify a checkout or ledger workflow. */
const root=path.dirname(new URL(import.meta.url).pathname),require=createRequire(import.meta.url);
assert(readFileSync("/proc/self/cgroup","utf8").includes("factory-jobs.slice"));
assert(!process.env.NODE_PATH,"Cold consumer must not resolve through NODE_PATH");
const credit=require.resolve("@mantajs/company-credit/modules/company-credit");
const core=require.resolve("@mantajs/core/modules/b2b-core");
assert(credit.startsWith(path.join(root,"node_modules/@mantajs/company-credit")));
assert(core.startsWith(path.join(root,"node_modules/@mantajs/core")));
const migrations=path.join(path.dirname(credit),"migrations"),snapshot=path.join(migrations,".snapshot-company-credit.json");
const hash=()=>createHash("sha256").update(readFileSync(snapshot)).digest("hex"),snapshotHash=hash();
const databases=JSON.parse(process.env.AUDIT_DATABASES!),checks:unknown[]=[];
for(const [scenario,selected]of Object.entries(databases) as [string,{url:string;database:string;marker:string}][]){
  const sql=new pg.Client({connectionString:selected.url});await sql.connect();
  try{
    const marker=(await sql.query("select current_database() as database,token from factory_model_audit_receipt")).rows[0];
    assert.equal(marker.database,selected.database);assert.equal(marker.token,selected.marker);
    const options=(withCore=false)=>{
      const sharedContainer=createMedusaContainer();sharedContainer.register({logger:asValue({info:console.log,warn:console.warn,error:(message:unknown)=>{throw Error(String(message));},debug(){}}),configModule:asValue({featureFlags:{},projectConfig:{workerMode:"server",databaseUrl:selected.url}})});
      return{sharedContainer,cwd:root,workerMode:"server" as const,sharedResourcesConfig:{database:{clientUrl:selected.url,pool:{min:0,max:2}}},modulesConfig:{[withCore?"b2b_core":"companyCredit"]:{resolve:withCore?core:credit}}};
    };
    if(scenario==="core_preinstalled")await MedusaAppMigrateUp(options(true));
    await MedusaAppMigrateUp(options());
    // Seed all five owned tables with a coherent available balance and hold.
    await sql.query(`insert into company_credit_account(id,company_id,currency_code,balance,raw_balance,metadata) values ('ccacc_asset','factory_asset_company','eur',123.1234567890123456789,'{"value":"123.1234567890123456789","precision":20}', '{"asset_fixture":true}')`);
    await sql.query(`insert into company_credit_transaction(id,type,amount,raw_amount,account_id) values ('cctxn_asset_credit','credit',200.1234567890123456789,'{"value":"200.1234567890123456789","precision":20}','ccacc_asset'),('cctxn_asset_hold','hold',77,'{"value":"77","precision":20}','ccacc_asset')`);
    await sql.query(`insert into company_credit_ledger_receipt(id,account_id,request_hash,transaction_ids) values ('cclr_asset_credit','ccacc_asset','asset_credit',array['cctxn_asset_credit']),('cclr_asset_hold','ccacc_asset','asset_hold',array['cctxn_asset_hold'])`);
    await sql.query(`insert into company_credit_checkout(id,request_hash,account_id,cart_id,amount,raw_amount,generation,state,hold_id,hold_receipt_id) values ('ccchk_asset','asset_hold','ccacc_asset','factory_asset_cart',77,'{"value":"77","precision":20}',1,'prepared','cctxn_asset_hold','cclr_asset_hold')`);
    await sql.query(`insert into company_credit_setting(id,key,enabled) values ('ccset_asset','company-credit',false)`);
    const capture=async()=>({
      constraints:(await sql.query("select c.relname as table_name,p.conname,p.contype,pg_get_constraintdef(p.oid,true) as definition from pg_constraint p join pg_class c on c.oid=p.conrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' order by c.relname,p.conname")).rows,
      indexes:(await sql.query("select tablename,indexname,indexdef from pg_indexes where schemaname='public' order by tablename,indexname")).rows,
      journal:(await sql.query("select * from mikro_orm_migrations order by name,id")).rows,
      account:(await sql.query("select * from company_credit_account order by id")).rows,
      transactions:(await sql.query("select * from company_credit_transaction order by id")).rows,
      receipts:(await sql.query("select * from company_credit_ledger_receipt order by id")).rows,
      checkouts:(await sql.query("select * from company_credit_checkout order by id")).rows,
      settings:(await sql.query("select * from company_credit_setting order by id")).rows,
    });
    const before=await capture(),files=readdirSync(migrations).sort();
    for(let i=0;i<2;i++){
      await MedusaAppMigrateGenerate(["companyCredit"],options());
      assert.deepEqual(readdirSync(migrations).sort(),files,"Native generation must not ship a new CREATE baseline");assert.equal(hash(),snapshotHash);
    }
    await MedusaAppMigrateUp(options());assert.deepEqual(await capture(),before,"Migration replay must preserve schema, native journal and all financial rows");
    for(const name of ["company_credit_account_balance_nonnegative","company_credit_transaction_amount_positive","company_credit_checkout_amount_positive","company_credit_checkout_generation_positive"])assert(before.constraints.some(row=>row.conname===name));
    assert(before.indexes.some(row=>row.indexname==="IDX_company_credit_account_company_id_currency_code_unique"));
    assert(before.journal.some(row=>row.name==="Migration20261211120001CompanyCreditRepair"));
    const violations:[string,string,string][]=[
      ["negative_balance",`update company_credit_account set balance=-1 where id='ccacc_asset'`,"23514"],
      ["zero_transaction",`update company_credit_transaction set amount=0 where id='cctxn_asset_credit'`,"23514"],
      ["zero_checkout",`update company_credit_checkout set amount=0 where id='ccchk_asset'`,"23514"],
      ["zero_generation",`update company_credit_checkout set generation=0 where id='ccchk_asset'`,"23514"],
      ["duplicate_company_currency",`insert into company_credit_account(id,company_id,currency_code) values ('ccacc_duplicate','factory_asset_company','eur')`,"23505"],
    ];
    await sql.query("begin");
    try{
      for(const [name,statement,code]of violations){
        await sql.query("savepoint asset_guard");let refused=false;
        try{await sql.query(statement);}catch(error){assert.equal((error as {code:string}).code,code,name);refused=true;}
        assert(refused,name);await sql.query("rollback to savepoint asset_guard");
      }
    }finally{await sql.query("rollback");}
    assert.deepEqual(await capture(),before);
    writeFileSync(path.join(root,scenario+"-PRESERVED.json"),JSON.stringify(before,null,2));
    checks.push({scenario,credit,core,snapshot_sha256:snapshotHash,native_generation_zero_diff_twice:true,migration_replay:true,financial_rows_and_journal_unchanged:true,custom_guards_refused:violations.map(([name])=>name)});
    writeFileSync(path.join(root,"NATIVE_RESULTS.json"),JSON.stringify(checks,null,2));
  }finally{await sql.end();}
}
