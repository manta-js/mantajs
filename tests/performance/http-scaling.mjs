import assert from 'node:assert/strict';
import { readFileSync,writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

// Uses real PostgreSQL instrumentation and authenticated HTTP. Provisioning belongs
// to the integration fixture, not this product regression test.
const fixture=path.resolve(process.env.PERFORMANCE_APP_ROOT);
const output=path.resolve(process.env.PERFORMANCE_OUTPUT);
const base=process.env.PERFORMANCE_BASE_URL ?? 'http://127.0.0.1:9979';
assert.equal(new URL(base).hostname,'127.0.0.1');
const dbUrl=new URL(process.env.DATABASE_URL);
assert.equal(dbUrl.hostname,'127.0.0.1');
assert.equal(dbUrl.pathname,'/medusa_suite_performance_223');
const {Client}=createRequire(path.join(fixture,'package.json'))('pg');
const db=new Client({connectionString:dbUrl.toString()});
await db.connect();
const config=JSON.parse(readFileSync(path.join(fixture,'.demo.json'),'utf8'));
const dataset=Number(process.env.PERFORMANCE_DATASET);
const samples=Number(process.env.PERFORMANCE_SAMPLES ?? 40);
const warmup=Number(process.env.PERFORMANCE_WARMUP ?? 5);
assert.ok([100,10000,100000].includes(dataset));
assert.ok(samples>=20 && warmup>=3);
const budgetMode=process.env.PERFORMANCE_ORDERS_BUDGET??'absolute-10';
assert.ok(['absolute-10','native-relative-v1'].includes(budgetMode));
const budgetPolicy=JSON.parse(readFileSync(new URL('./orders-budget.json',import.meta.url),'utf8'));
const receipt={orders_budget:{mode:budgetMode,policy:budgetPolicy},dataset,samples,warmup,cache:'application-warm; first measured separately; OS/Postgres cache not flushed',measurements:[],sql:[],errors:[],violations:[]};
const save=()=>writeFileSync(output,JSON.stringify(receipt,null,2));
async function http(url,token,options={}) {
 const start=performance.now();
 const r=await fetch(base+url,{...options,headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})}});
 const text=await r.text();const ms=performance.now()-start;
 let json;try{json=JSON.parse(text)}catch{throw Error(`Non-JSON HTTP ${r.status} for ${url}`)}
 assert.equal(r.status,200,`${url}: ${r.status} ${text.slice(0,250)}`);
 return {json,ms};
}
async function snapshot(){
 const {rows}=await db.query("select userid::text,queryid::text,toplevel,query,calls::float8 from pg_stat_statements where dbid=(select oid from pg_database where datname=current_database()) and query not like '%pg_stat_statements%'");
 return new Map(rows.map(r=>{r.stat_key=`${r.userid}:${r.queryid}:${r.toplevel}`;return[r.stat_key,r]}));
}
function delta(before,after){return [...after.values()].map(r=>({...r,calls:r.calls-(before.get(r.stat_key)?.calls??0)})).filter(r=>r.calls>0)}
const summary=values=>{
 const sorted=[...values].sort((a,b)=>a-b),mean=values.reduce((a,b)=>a+b,0)/values.length;
 return {n:values.length,p50_ms:sorted[Math.ceil(values.length*.5)-1],p95_ms:sorted[Math.ceil(values.length*.95)-1],min_ms:sorted[0],max_ms:sorted.at(-1),mean_ms:mean,stddev_ms:Math.sqrt(values.reduce((n,v)=>n+(v-mean)**2,0)/values.length)};
};
try {
 const companyMode=process.env.PERFORMANCE_COMPANY_PROFILE??'uniform-one-order';
 assert.ok(['uniform-one-order','directory-hotspot-v1'].includes(companyMode));
 const companyExpectations=companyMode==='directory-hotspot-v1'?JSON.parse(readFileSync(path.join(fixture,'.company-expectations.json'),'utf8')):null;
 if(companyExpectations)receipt.company_surface={policy:JSON.parse(readFileSync(new URL('./company-surface-profile.json',import.meta.url),'utf8')),fixture:companyExpectations};
 receipt.authentication_guards=[];
 for(const route of ['/admin/b2b/carts','/admin/performance/carts/baseline','/admin/performance/carts/candidate']){
  const unauthenticated=await fetch(base+route);await unauthenticated.text();
  receipt.authentication_guards.push({route,status:unauthenticated.status,expected:401});
  assert.equal(unauthenticated.status,401,'Native merchant authentication must protect all comparison routes');
 }
 const auth=await http('/auth/user/emailpass',null,{method:'POST',body:JSON.stringify({email:config.merchant.email,password:config.merchant.password})});
 const token=auth.json.token;assert.ok(token);
 // No request against the instrumented DB: capture background traffic in the same window.
 const idleBefore=await snapshot();await new Promise(resolve=>setTimeout(resolve,250));
 receipt.background_sql=delta(idleBefore,await snapshot());
 const endpoints=[
  {name:'orders',url:'/admin/b2b/orders?limit=20',key:'orders'},
  {name:'orders_scoped',resource:'orders',expected_count:1,expected_page:1,url:'/admin/b2b/companies/perf_company_000001/orders?limit=20',key:'orders'},
  {name:'companies',url:'/admin/b2b/companies?limit=20',key:'companies'},
  {name:'carts_official',url:'/admin/b2b/carts?limit=20',key:'carts'},
  ...[1,20,100].flatMap(limit=>[
   {name:`carts_baseline_${limit}`,url:`/admin/performance/carts/baseline?limit=${limit}`,key:'carts'},
   {name:`carts_candidate_${limit}`,url:`/admin/performance/carts/candidate?limit=${limit}`,key:'carts'},
  ]),
 ];
 const coldEndpoint=process.env.PERFORMANCE_COLD_ENDPOINT;
 const resources=(process.env.PERFORMANCE_RESOURCES??'orders,companies,carts').split(',');
 receipt.orders_budget.applicable=resources.includes('orders');
 const selected=coldEndpoint?endpoints.filter(e=>e.name===coldEndpoint):endpoints.filter(e=>resources.includes(e.resource??(e.name.startsWith('carts')?'carts':e.name)));
 if(coldEndpoint)assert.equal(selected.length,1);
 const shapes=new Map();
 for(const endpoint of selected){
  const first=await http(endpoint.url,token);
  assert.ok(first.json.count>=(endpoint.expected_count??dataset),`Dataset not represented in ${endpoint.name}: ${first.json.count} < ${dataset}`);
  assert.equal(first.json[endpoint.key].length,endpoint.expected_page??Math.min(Number(new URL('http://x'+endpoint.url).searchParams.get('limit')),dataset));
  if(endpoint.name==='companies'){
   assert.ok(first.json.companies.every(company=>company.id.startsWith('perf_company_')),'Companies page must contain synthetic scaling data');
   if(companyExpectations)assert.deepEqual(first.json.companies.map(company=>company.id),companyExpectations.company_ids,'Company surface must exercise its configured dense page');
   for(const company of first.json.companies){assert.equal(company.order_count,companyExpectations?companyExpectations.order_counts[company.id]:1);assert.equal(company.buyer_count,0);assert.equal(company.sales_representative_count,0);}
  }
  if(endpoint.resource==='orders'||endpoint.name==='orders')assert.ok(first.json.orders.every(order=>order.id.startsWith('perf_order_')&&order.b2b_context?.company_id===order.company?.id),'Orders page must preserve native company attribution');
  if(endpoint.name.startsWith('carts_')) {
   assert.ok(first.json.carts.every(cart=>cart.id.startsWith('perf_cart_')&&cart.purchase_state?.state==='open'),'Cart page must contain live native synthetic carts');
   const limit=new URL('http://x'+endpoint.url).searchParams.get('limit');
   const normalized=first.json;
   if(shapes.has(limit)) assert.deepEqual(normalized,shapes.get(limit),'Carts DTO/filter/pagination regression');
   else shapes.set(limit,normalized);
  }
  if(coldEndpoint){
   receipt.measurements.push({endpoint:endpoint.name,url:endpoint.url,process_cold_request_ms:first.ms,actual_resource_count:first.json.count,n:1,classification:'First endpoint request after backend process restart; authentication warm; PostgreSQL/OS caches not flushed'});
   receipt.status='passed';save();continue;
  }
  for(let i=0;i<warmup;i++) await http(endpoint.url,token);
  const before=await snapshot(),result=await http(endpoint.url,token),queries=delta(before,await snapshot());
  const dataQueries=queries.filter(r=>!/^\s*(begin|commit|rollback|set\b)/i.test(r.query));
  receipt.sql.push({endpoint:endpoint.name,n:1,total_calls:queries.reduce((n,r)=>n+r.calls,0),data_calls:dataQueries.reduce((n,r)=>n+r.calls,0),queries});
  const times=[];
  for(let i=0;i<samples;i++)times.push((await http(endpoint.url,token)).ms);
  const measurement={endpoint:endpoint.name,url:endpoint.url,first_request_ms:first.ms,actual_resource_count:first.json.count,returned_count:first.json[endpoint.key].length,...summary(times),raw_ms:times};
  receipt.measurements.push(measurement);save();
  if(endpoint.name==='orders'){
   const coreCalls=queries.reduce((n,r)=>n+r.calls,0);
   receipt.orders_budget.absolute_observed_sql=coreCalls;
   receipt.orders_budget.absolute_10_passed=coreCalls<=10;
   if(budgetMode==='absolute-10'&&coreCalls>10)receipt.violations.push('Orders exceed historical10 total SQL calls');
   if(budgetMode==='native-relative-v1'){
    const ids=first.json.orders.map(row=>row.id);
    const route='/admin/performance/orders/native?'+new URLSearchParams([...ids.map((id,i)=>[`id[${i}]`,id]),['limit','20']]).toString();
    const nativeFirst=(await http(route,token)).json;
    assert.deepEqual(nativeFirst.effective_fields,nativeFirst.fields,'Native effective fields must retain every default Admin field');
    assert.deepEqual(first.json.orders.map(({company,b2b_context,...order})=>order),nativeFirst.orders,'Native comparison must preserve the entire default projection');
    for(let i=0;i<warmup;i++)await http(route,token);
    const nativeSamples=[];
    for(let i=0;i<3;i++){const previous=await snapshot();await http(route,token);const nativeQueries=delta(previous,await snapshot());nativeSamples.push({total_calls:nativeQueries.reduce((n,r)=>n+r.calls,0),queries:nativeQueries});}
    assert.equal(new Set(nativeSamples.map(row=>row.total_calls)).size,1,'Native baseline SQL count must be stable');
    const nativeCalls=nativeSamples[0].total_calls;
    Object.assign(receipt.orders_budget,{native_baseline:{same_order_ids:ids,default_fields:nativeFirst.fields,effective_fields:nativeFirst.effective_fields,projection_equality:'passed',sql_samples:nativeSamples,latency_comparison_limit:'Native count is filtered to20IDs; Core count remains global. No equivalent-scan latency claim.'},native_observed_sql:nativeCalls,core_overhead_sql:coreCalls-nativeCalls,relative_passed:coreCalls<=nativeCalls+budgetPolicy.max_core_overhead_sql});
    if(!receipt.orders_budget.relative_passed)receipt.violations.push('Orders exceed measured native SQL baseline+2');
   }
  }
  if(endpoint.name==='orders_scoped')receipt.scoped_orders={total_sql:queries.reduce((n,r)=>n+r.calls,0),resource_count:first.json.count,company_table_reads_observed:queries.filter(row=>/\bfrom\s+"?b2b_company\b"?/i.test(row.query)).reduce((sum,row)=>sum+row.calls,0),classification:'Informational; retrieveCompany existence lookup is separate from global/native+2 budget'};
  if(endpoint.name==='companies'){
   const aggregates=queries.filter(r=>r.query.includes('sales_representative_count')&&r.query.includes('buyer_count'));
   if(aggregates.reduce((n,r)=>n+r.calls,0)!==1)receipt.violations.push('Companies must aggregate page counts in one query');
  }
  if(endpoint.name!=='orders_scoped' && !endpoint.name.startsWith('carts_baseline') && measurement.p95_ms>=500)receipt.violations.push(`${endpoint.name}: p95 ${measurement.p95_ms}ms >=500ms`);
 }
 const cartQueries=receipt.sql.filter(r=>r.endpoint.startsWith('carts_candidate_'));
 if(!coldEndpoint&&resources.includes('carts'))assert.equal(new Set(cartQueries.map(r=>r.data_calls)).size,1,'Candidate Carts SQL calls must remain constant with page size');
 receipt.status=receipt.violations.length?'failed':'passed';save();
 assert.equal(receipt.violations.length,0,receipt.violations.join('; '));
} catch(error){receipt.status='failed';receipt.errors.push(error.stack);save();throw error}
finally {await db.end()}
