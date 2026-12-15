import 'reflect-metadata';
import assert from 'node:assert/strict';
import pg from 'pg';
import { listCompanyPayments } from '../src/lib/company-payment-list.ts';
// Isolated PostgreSQL SQL projection contract. This is not a native checkout recipe.
const database = process.env.PAYMENT_PROBE_DATABASE_URL;
assert.ok(database?.endsWith('/manta_payment_probe'), 'requires isolated probe database');
const db = new pg.Pool({connectionString:database});
try {
 await db.query(`
 create table b2b_company (id text primary key,name text,deleted_at timestamptz);
 create table "order" (id text primary key,display_id integer,is_draft_order boolean,created_at timestamptz,deleted_at timestamptz);
 create table b2b_order_context (order_id text,company_id text,deleted_at timestamptz);
 create table order_payment_collection (order_id text,payment_collection_id text,deleted_at timestamptz);
 create table payment (id text primary key,provider_id text,currency_code text,created_at timestamptz,amount numeric,captured_at timestamptz,canceled_at timestamptz,payment_collection_id text,deleted_at timestamptz);
 create table capture (id text primary key,payment_id text,amount numeric,deleted_at timestamptz);
 create table refund (id text primary key,payment_id text,amount numeric,deleted_at timestamptz);
 insert into b2b_company values('co1','Synthetic Wholesale',null),('co2','Other Business',null);
 insert into "order" values('order1',1001,false,'2026-01-01',null),('personal',1002,false,'2026-01-02',null),('draft',1003,true,'2026-01-03',null),('order2',1004,false,'2026-01-04',null),('precise',1005,false,'2026-01-05',null);
 insert into b2b_order_context values('order1','co1',null),('draft','co1',null),('order2','co2',null),('precise','co1',null);
 insert into order_payment_collection values('order1','pc1',null),('personal','pc2',null),('draft','pc3',null),('order2','pc4',null),('precise','pc5',null);
 insert into payment values('pay_refunded','pp_bank','eur','2026-01-01',100,null,null,'pc1',null),('pay_personal','pp_system','eur','2026-01-02',100,null,null,'pc2',null),('pay_draft','pp_system','eur','2026-01-03',100,null,null,'pc3',null),('pay_authorized','pp_system','eur','2026-01-04',60,null,null,'pc4',null),('pay_precise','pp_system','eur','2026-01-05',0.1234567890123456789,null,null,'pc5',null);
 insert into capture values('cp1','pay_refunded',40,null),('cp2','pay_refunded',60,null),('cp_deleted','pay_refunded',1000,now()),('cp_personal','pay_personal',100,null),('cp_draft','pay_draft',100,null),('cp_precise','pay_precise',0.1234567890123456789,null);
 insert into refund values('rf1','pay_refunded',10,null),('rf2','pay_refunded',20,null),('rf_deleted','pay_refunded',7,now());
 `);
 const calls:any[]=[];
 const scope={hasRegistration:()=>false,resolve:()=>({raw:async(sql:string,bindings:unknown[])=>{calls.push(sql);return db.query(sql.replace(/\?/g,()=>`$${++n}`),bindings as any[]);}})};
 let n=0;
 async function list(query:Record<string,unknown>) {
  const s={...scope,resolve:()=>({raw:async(sql:string,bindings:unknown[])=>{n=0;return db.query(sql.replace(/\?/g,()=>`$${++n}`),bindings as any[]);}})};
  let value:any;await listCompanyPayments({auth_context:{actor_type:'user',actor_id:'merchant'},scope:s,query} as any,{setHeader(){},json(v:any){value=v;}} as any);return value;
 }
 const all=await list({});assert.equal(all.count,3);assert.equal(all.payments.length,3);assert.ok(all.payments.every((p:any)=>!['pay_personal','pay_draft'].includes(p.id)));
 const refund=all.payments.find((p:any)=>p.id==='pay_refunded');assert.equal(refund.captured_amount,'100');assert.equal(refund.refunded_amount,'30');assert.equal(refund.received_amount,'70');assert.equal(refund.status,'partially_refunded');
 const authorized=all.payments.find((p:any)=>p.id==='pay_authorized');assert.equal(authorized.status,'authorized');assert.equal(authorized.captured_amount,'0');
 const precise=all.payments.find((p:any)=>p.id==='pay_precise');assert.equal(precise.amount,'0.1234567890123456789');assert.equal(precise.captured_amount,'0.1234567890123456789');
 const filtered=await list({company_id:'co1',status:'partially_refunded',q:'Wholesale',limit:1,offset:0});assert.equal(filtered.count,1);assert.equal(filtered.payments[0].id,'pay_refunded');
 const descending=await list({order:'-amount'});assert.deepEqual(descending.payments.map((p:any)=>p.id),['pay_refunded','pay_authorized','pay_precise']);
 const ascending=await list({order:'amount'});assert.deepEqual(ascending.payments.map((p:any)=>p.id),['pay_precise','pay_authorized','pay_refunded']);
 const paged=await list({limit:1,offset:2});assert.equal(paged.count,3);assert.equal(paged.payments.length,1);
 assert.equal((await list({q:"%' OR 1=1 --"})).count,0);
 console.log(JSON.stringify({status:'passed',checks:12,scope:'isolated PostgreSQL native-shaped projection fixtures, not a native checkout receipt'}));
} finally {await db.end();}
