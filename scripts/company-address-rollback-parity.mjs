import assert from 'node:assert/strict';
import {Client}from'pg';
import{mkdir,writeFile}from'node:fs/promises';
process.loadEnvFile('apps/core-demo/.env');
const database=new URL(process.env.DATABASE_URL);assert.ok(['127.0.0.1','localhost'].includes(database.hostname)&&database.pathname==='/medusa_b2b_core_demo');
const db=new Client({connectionString:database.toString()});await db.connect();
const base='http://127.0.0.1:9102',trace=[],stamp=Date.now().toString(36),name='guide_address_fault_'+stamp;let admin,alice,key,company,error;
async function api(path,{method='GET',body,auth=admin,expected}={}){const r=await fetch(base+path,{method,headers:{'content-type':'application/json',...(auth?{authorization:'Bearer '+auth}:{}),...(key?{'x-publishable-api-key':key}:{})},...(body?{body:JSON.stringify(body)}:{})});const data=await r.json().catch(()=>null);trace.push({method,path,status:r.status});assert.ok(expected?[expected].flat().includes(r.status):r.ok,`${method} ${path}: ${r.status} ${JSON.stringify(data)}`);return data;}
const addr={first_name:'Proof',last_name:'Rollback',address_1:'1 Synthetic Avenue',city:'Paris',postal_code:'75001',country_code:'fr'};
let before,after;
try{
 const f=await api('/demo/config',{auth:null});assert.equal(f.core_demo,true);key=f.publishable_key;admin=(await api('/auth/user/emailpass',{method:'POST',auth:null,body:{email:'demo-admin@example.test',password:'DemoAdmin!2026'}})).token;alice=(await api('/auth/customer/emailpass',{method:'POST',auth:null,body:f.alice})).token;const customer=(await api('/store/customers/me',{auth:alice})).customer;
 company=(await api('/admin/b2b/companies',{method:'POST',body:{name:'Rollback address '+stamp,slug:'rollback-address-'+stamp,currency_code:'eur',billing_address:addr}})).company;
 await api(`/admin/b2b/companies/${company.id}/buyers`,{method:'POST',body:{customer_id:customer.id}});
 const root=`/store/b2b/companies/${company.id}/addresses`;
 const old=(await api(root,{method:'POST',auth:alice,body:{...addr,label:'Existing default',is_default_shipping:true}})).address;
 before=(await db.query('select id,is_default_shipping from b2b_company_address where company_id=$1 and deleted_at is null order by id',[company.id])).rows;
 assert.ok(before.find(a=>a.id===old.id).is_default_shipping);
 await db.query(`create function ${name}() returns trigger language plpgsql as $body$ begin if NEW.company_id = TG_ARGV[0] and NEW.label = TG_ARGV[1] then raise exception 'Synthetic address insert failure'; end if; return NEW; end; $body$`);
 assert.match(company.id,/^[a-zA-Z0-9_]+$/);
 await db.query(`create trigger ${name} before insert on b2b_company_address for each row execute function ${name}('${company.id}','${name}')`);
 await api(root,{method:'POST',auth:alice,body:{...addr,label:name,is_default_shipping:true},expected:[400,500]});
 after=(await db.query('select id,is_default_shipping from b2b_company_address where company_id=$1 and deleted_at is null order by id',[company.id])).rows;
 assert.deepEqual(after,before,'Failure after clearing/flushing old default must roll back every address row');
 const visible=(await api(root,{auth:alice})).addresses;assert.equal(visible.find(a=>a.id===old.id).is_default_shipping,true);assert.ok(!visible.some(a=>a.label===name));
}catch(e){error={message:e.message,stack:e.stack};console.error(e.stack);process.exitCode=1;}finally{const cleanupErrors=[];for(const statement of [`drop trigger if exists ${name} on b2b_company_address`,`drop function if exists ${name}()`])try{await db.query(statement)}catch(e){cleanupErrors.push(e.message)};if(company)try{await api(`/admin/b2b/companies/${company.id}`,{method:'POST',body:{status:'suspended'}})}catch(e){cleanupErrors.push(e.message)}await db.end();await mkdir('artifacts/b2b-guide',{recursive:true});await writeFile('artifacts/b2b-guide/address-rollback-receipt.json',JSON.stringify({result:error||cleanupErrors.length?'failed':'passed',checks:trace.length,trace,before,after,proof:'Real PostgreSQL insert trigger failure after native default reset/flush; transaction restores previous default and rows.',cleanupErrors,...(error?{error}:{})},null,2));if(cleanupErrors.length)process.exitCode=1;}
console.log(trace.length+' HTTP; real PostgreSQL address rollback');
