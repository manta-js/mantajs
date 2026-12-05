import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
const app=path.resolve(process.env.PERFORMANCE_APP_ROOT),output=path.resolve(process.env.PERFORMANCE_OUTPUT),url=new URL(process.env.DATABASE_URL);
assert.equal(url.hostname,'127.0.0.1');assert.equal(url.pathname,'/medusa_suite_performance_223');
const base='http://127.0.0.1:9979',config=JSON.parse(readFileSync(path.join(app,'.demo.json'),'utf8'));
const {Client}=createRequire(path.join(app,'package.json'))('pg'),db=new Client({connectionString:url.toString()});await db.connect();
const budgetMode=process.env.PERFORMANCE_ORDERS_BUDGET??'absolute-10';assert.ok(['absolute-10','native-relative-v1'].includes(budgetMode));
const policy=JSON.parse(readFileSync(new URL('./orders-budget.json',import.meta.url),'utf8'));
const receipt={budget_mode:budgetMode,policy,purpose:'Intrinsic native Medusa 2.23 list workflow SQL versus Core company attribution, same twenty native Order IDs and defaultAdminOrderFields',samples:20,warmup:5,sql_samples:3,measurements:[],sql:[],errors:[],latency_limit:'No new scoped/native comparison SLA; native ID filter has exact20 count while Core global count covers entire synthetic dataset'};
const save=()=>writeFileSync(output,JSON.stringify(receipt,null,2));
const request=async(route,token,options={})=>{const start=performance.now();const response=await fetch(base+route,{...options,headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})}});const json=await response.json();assert.equal(response.status,200,`${route}: ${response.status}`);return{json,ms:performance.now()-start}};
async function snapshot(){const{rows}=await db.query("select userid::text,queryid::text,toplevel,query,calls::float8 from pg_stat_statements where dbid=(select oid from pg_database where datname=current_database()) and query not like '%pg_stat_statements%'");return new Map(rows.map(r=>{r.stat_key=`${r.userid}:${r.queryid}:${r.toplevel}`;return[r.stat_key,r]}))}
const delta=(before,after)=>[...after.values()].map(r=>({...r,calls:r.calls-(before.get(r.stat_key)?.calls??0)})).filter(r=>r.calls>0);
try{
 const token=(await request('/auth/user/emailpass',null,{method:'POST',body:JSON.stringify({email:config.merchant.email,password:config.merchant.password})})).json.token;assert.ok(token);
 const coreRoute='/admin/b2b/orders?limit=20',core=(await request(coreRoute,token)).json;
 const ids=core.orders.map(row=>row.id);assert.equal(ids.length,20);assert.ok(ids.every(id=>/^perf_order_\d{6}$/.test(id)));
 const nativeRoute='/admin/performance/orders/native?'+new URLSearchParams([...ids.map((id,i)=>[`id[${i}]`,id]),['limit','20']]).toString();
 const native=(await request(nativeRoute,token)).json;
 const stripped=core.orders.map(({b2b_context,company,...order})=>order);
 assert.deepEqual(stripped,native.orders,'Native projection values must match the Core rows exactly after removing only Core attribution fields');
 receipt.identical_order_ids=ids;receipt.fields=native.fields;receipt.effective_fields=native.effective_fields;receipt.core_resource_count=core.count;receipt.native_filtered_count=native.count;receipt.native_projection_equality='passed';
 for(const route of[coreRoute,nativeRoute]){const response=await fetch(base+route);await response.text();assert.equal(response.status,401)}
 const idle=await snapshot();await new Promise(resolve=>setTimeout(resolve,250));receipt.background_sql=delta(idle,await snapshot());
 for(const[name,route]of[['core',coreRoute],['native',nativeRoute]]){
  for(let i=0;i<5;i++)await request(route,token);
  const sql=[];
  for(let i=0;i<3;i++){const before=await snapshot();await request(route,token);const queries=delta(before,await snapshot());sql.push({total_calls:queries.reduce((sum,row)=>sum+row.calls,0),queries})}
  receipt.sql.push({endpoint:name,samples:sql});
  const raw=[];for(let i=0;i<20;i++)raw.push((await request(route,token)).ms);
  const sorted=[...raw].sort((a,b)=>a-b),mean=raw.reduce((sum,x)=>sum+x,0)/raw.length;
  receipt.measurements.push({endpoint:name,n:raw.length,p95_ms:sorted[Math.ceil(raw.length*.95)-1],mean_ms:mean,stddev_ms:Math.sqrt(raw.reduce((sum,x)=>sum+(x-mean)**2,0)/raw.length),raw_ms:raw});save();
 }
 const calls=name=>receipt.sql.find(row=>row.endpoint===name).samples.map(row=>row.total_calls);
 receipt.core_calls=calls('core');receipt.native_calls=calls('native');receipt.core_minus_native=receipt.core_calls.map((n,i)=>n-receipt.native_calls[i]);receipt.core_budget_10_passed=receipt.core_calls.every(n=>n<=10);
 assert.equal(new Set(receipt.native_calls).size,1,'Native SQL baseline must be stable across its three measured samples');
 assert.equal(new Set(receipt.core_calls).size,1,'Core SQL count must be stable across its three measured samples');
 receipt.relative_budget_passed=receipt.core_minus_native.every(n=>n<=policy.max_core_overhead_sql);receipt.status=budgetMode==='native-relative-v1'?(receipt.relative_budget_passed?'passed':'failed'):'measured';save();
 if(budgetMode==='native-relative-v1')assert.ok(receipt.relative_budget_passed,'Core exceeds measured native+2 SQL budget');
}catch(error){receipt.status='failed';receipt.errors.push(error.stack);save();throw error}finally{await db.end()}
