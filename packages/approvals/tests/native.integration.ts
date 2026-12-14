import assert from "node:assert/strict";
import {createHash,randomUUID} from "node:crypto";
import {createRequire} from "node:module";
import {dirname,join} from "node:path";
import {readFile,writeFile} from "node:fs/promises";
import {createCartCreditLinesWorkflow} from "@medusajs/medusa/core-flows";
import type {ExecArgs} from "@medusajs/framework/types";
import {ContainerRegistrationKeys,Modules} from "@medusajs/framework/utils";
import type ApprovalModuleService from "../src/modules/approval/service";
import {nativeApprovalPlacementResolver,resolveApprovalActor,approvalSnapshotHash} from "@mantajs/approvals/extensions";
import type {B2BPurchaseInput} from "@mantajs/core/extensions";
import type CoreModule from "@mantajs/core/modules/b2b-core";
type CoreService=InstanceType<typeof CoreModule.service>;

/** Native Medusa module/plugin bootstrap and real PostgreSQL persistence only.
 * Native order/payment placement and HTTP cart mutations are separate recipes. */
export default async function verify({container}:ExecArgs) {
 const core=container.resolve<CoreService>("b2b_core");
 const customers=container.resolve(Modules.CUSTOMER),carts=container.resolve(Modules.CART);
 const orders=container.resolve(Modules.ORDER),db=container.resolve(ContainerRegistrationKeys.PG_CONNECTION);
 const qa=await db.raw("select current_database() as database, token from factory_approval_native_receipt");
 assert.equal(qa.rows.length,1);assert.equal(qa.rows[0].database,process.env.APPROVAL_NATIVE_DATABASE);assert.equal(qa.rows[0].token,process.env.APPROVAL_NATIVE_MARKER);
 console.log("APPROVAL_NATIVE_QA_MARKER_PASS");
 const roleColumn=await db.raw("select column_name from information_schema.columns where table_schema=current_schema() and table_name='b2b_buyer' and column_name='role'");
 assert.equal(roleColumn.rows.length,1,"Core Buyer.role migration must be present alongside Approval migrations");
 const phase=process.env.APPROVAL_NATIVE_PHASE??"fresh",statePath=process.env.APPROVAL_NATIVE_STATE!;
 assert(statePath);
 if(phase==="preinstall") {
  const company=await core.createCompanyWithBilling({name:"Company before Approval install",slug:"approval-existing"});
  const customer=await customers.createCustomers({email:"approval-existing@example.test"});
  await writeFile(statePath+".existing",JSON.stringify({company:company.id,customer:customer.id}));return;
 }
 const service=container.resolve<ApprovalModuleService>("approval");
 for(const table of ["approval","approval_status","approval_settings","approval_policy","approval_budget","approval_reservation","approval_outbox"]) {
  const exists=await db.raw("select to_regclass(?) as name",[table]);assert.equal(exists.rows[0].name,table,"Native Approval table migration must run");
 }

 assert(core.extensions.list().some((extension:{id:string})=>extension.id==="mantajs.approvals"),"Native WorkflowLoader must register the Approval extension");
 if(phase==="upgrade") {
  const previous=JSON.parse(await readFile(statePath+".existing","utf8"));
  assert.equal((await core.retrieveCompany(previous.company)).name,"Company before Approval install");
  assert.equal((await customers.retrieveCustomer(previous.customer)).email,"approval-existing@example.test");
 }
 if(phase==="replay") {
  const state=JSON.parse(await readFile(statePath,"utf8"));
  const budget=await db.raw('select reserved::text,committed::text from approval_budget where buyer_id=?',[state.buyer]);
  assert.equal(Number(budget.rows[0].reserved),0);assert.equal(Number(budget.rows[0].committed),1.4);
  assert.equal((await service.retrieveApproval(state.approval)).consumed_order_id,state.order);
  assert.equal((await service.pendingOutbox()).length,0);console.log("APPROVAL_NATIVE_REPLAY_PASS");return;
 }
 const company=await core.createCompanyWithBilling({name:"Approval native Company",slug:"approval-native"});
 const otherCompany=await core.createCompanyWithBilling({name:"Other Approval Company",slug:"approval-other"});
 const [employeeCustomer,adminCustomer,otherCustomer]=await customers.createCustomers([
  {email:"approval-employee@example.test"},{email:"approval-admin@example.test"},{email:"approval-other@example.test"},
 ]);
 const employee=await core.createBuyers({company_id:company.id,customer_id:employeeCustomer.id,role:"employee"});
 const admin=await core.createBuyers({company_id:company.id,customer_id:adminCustomer.id});
 await core.createBuyers({company_id:otherCompany.id,customer_id:otherCustomer.id});
 assert.equal(admin.role,"admin");
 const adminActor=await resolveApprovalActor(container,company.id,adminCustomer.id);
 const otherActor=await resolveApprovalActor(container,otherCompany.id,otherCustomer.id);
 const actor=await resolveApprovalActor(container,company.id,employeeCustomer.id);
 async function candidate(price:string,key:string) {
  const cart=await carts.createCarts({currency_code:"eur",email:employeeCustomer.email,customer_id:adminCustomer.id,items:[{title:"Native approval item",quantity:1,unit_price:price}]});
  await core.createCartContexts({company_id:company.id,cart_id:cart.id,customer_id:adminCustomer.id,origin:"store"});
  const input={schema_version:1,operation:"cart.complete",commerce_type:"b2b",company_id:company.id,customer_id:employeeCustomer.id,actor:{type:"customer",id:employeeCustomer.id},origin:"store",cart_id:cart.id,currency_code:"eur",region_id:null,sales_channel_id:null,email:null,items:[],total:999} as B2BPurchaseInput;
  const resolved=await nativeApprovalPlacementResolver(input,{container});
  assert(resolved.cart_id,"Native Cart fixture must retain its Cart ID");
  return {...resolved,cart_id:resolved.cart_id,...actor,snapshot_hash:approvalSnapshotHash(resolved.snapshot),idempotency_key:key};
 }
 const localRequire=createRequire(join(process.cwd(),"package.json"));
 const apiFile=join(dirname(localRequire.resolve("@mantajs/approvals/package.json")),".medusa/server/src/api/store/b2b/companies/[company_id]/carts/[cart_id]/approval/route.js");
 const getCartStatus=localRequire(apiFile).GET;
 async function cartStatus(cart_id:string,customer_id:string) {
  let response:any;
  await getCartStatus({scope:container,params:{company_id:company.id,cart_id},auth_context:{actor_type:"customer",actor_id:customer_id},query:{amount:"999",role:"admin",buyer_id:"forged"}},{json:(value:unknown)=>{response=value;}});
  return response;
 }
 const approvalCounts=async()=>(await db.raw('select (select count(*) from approval_policy)::text as policies,(select count(*) from approval_budget)::text as budgets,(select count(*) from approval_reservation)::text as reservations,(select count(*) from approval)::text as approvals,(select count(*) from approval_outbox)::text as outbox')).rows[0];
 const free=await candidate("0","free");assert.equal(free.amount,"0");
 const beforeRead=await approvalCounts();
 const freeStatus=await cartStatus(free.cart_id,employeeCustomer.id);
 assert.equal(freeStatus.role,"employee");assert.equal(freeStatus.amount,"0");assert.equal(freeStatus.limit,"0");assert.equal(freeStatus.can_place,false);
 const adminStatus=await cartStatus(free.cart_id,adminCustomer.id);
 assert.equal(adminStatus.role,"admin");assert.equal(adminStatus.limit,null);assert.equal(adminStatus.can_place,true);
 assert.equal(await service.canPlace(free),false);assert.deepEqual(await approvalCounts(),beforeRead,"Status GET/preflight cannot write budget/policy/reservation/outbox rows");

 await assert.rejects(()=>service.preparePlacement(free));
 const freeRequest=await service.requestApproval(free);
 const blockedAdmin=await cartStatus(free.cart_id,adminCustomer.id);assert.equal(blockedAdmin.can_place,false);assert.equal(blockedAdmin.request.id,freeRequest.id);

 await assert.rejects(()=>service.decideApproval({id:freeRequest.id,actor,status:"approved"}));
 await assert.rejects(()=>service.decideApproval({id:freeRequest.id,actor:otherActor,status:"approved"}));
 await service.decideApproval({id:freeRequest.id,actor:adminActor,status:"rejected"});
 await service.setMonthlyLimit({company_id:company.id,buyer_id:employee.id,currency_code:"eur",limit:"1"});
 const first=await candidate("0.7","first"),second=await candidate("0.7","second");
 assert.equal(first.amount,"0.7");assert.equal(second.amount,"0.7");
 await createCartCreditLinesWorkflow(container).run({input:[{cart_id:first.cart_id,amount:0.2,reference:"approval-native-test",reference_id:"fixture",metadata:null}]});
 const fundedInput={schema_version:1,operation:"cart.complete",commerce_type:"b2b",company_id:company.id,customer_id:employeeCustomer.id,actor:{type:"customer",id:employeeCustomer.id},origin:"store",cart_id:first.cart_id,currency_code:"eur",region_id:null,sales_channel_id:null,email:null,items:[],total:999} as B2BPurchaseInput;
 const funded=await nativeApprovalPlacementResolver(fundedInput,{container});
 assert.equal(funded.amount,"0.7");assert.equal(approvalSnapshotHash(funded.snapshot),first.snapshot_hash);

 const raced=await Promise.allSettled([service.preparePlacement(first),service.preparePlacement(second)]);
 assert.equal(raced.filter(result=>result.status==="fulfilled").length,1,"Concurrent SQL reservations cannot both spend the same budget");
 const winnerIndex=raced.findIndex(result=>result.status==="fulfilled"),winner=[first,second][winnerIndex],loser=[first,second][1-winnerIndex];
 const held=(raced[winnerIndex] as PromiseFulfilledResult<NonNullable<Awaited<ReturnType<typeof service.preparePlacement>>>>).value!;
 assert.deepEqual(await service.preparePlacement(winner),held);
 await service.compensatePlacement({receipt:held});await service.compensatePlacement({receipt:held});
 const retried=(await service.preparePlacement(winner))!;assert.equal(retried.generation,held.generation+1);
 await service.compensatePlacement({receipt:held});
 const order=await orders.createOrders({currency_code:"eur",items:[]});
 await service.completePlacement({receipt:retried,order_id:order.id});await service.completePlacement({receipt:retried,order_id:order.id});
 const request=await service.requestApproval(loser);
 await assert.rejects(()=>service.assertCartMutable(loser.cart_id));
 await service.decideApproval({id:request.id,actor:adminActor,status:"approved"});
 await assert.rejects(()=>service.preparePlacement({...loser,approval_id:request.id,snapshot_hash:"changed"}));
 const approved=await service.preparePlacement({...loser,approval_id:request.id});
 assert(approved);const approvedOrder=await orders.createOrders({currency_code:"eur",items:[]});
 await service.completePlacement({receipt:approved,order_id:approvedOrder.id});
 await assert.rejects(()=>service.preparePlacement({...loser,idempotency_key:"reused-approval",approval_id:request.id}));
 const budget=await db.raw('select reserved::text,committed::text from approval_budget where buyer_id=?',[employee.id]);
 assert.equal(Number(budget.rows[0].reserved),0);assert.equal(Number(budget.rows[0].committed),1.4);
 assert((await service.pendingOutbox()).length>=3);
 await service.setMonthlyLimit({company_id:company.id,buyer_id:employee.id,currency_code:"eur",limit:"0.5"});
 const currentBudget=await service.monthlyAutonomy({company_id:company.id,buyer_id:employee.id,currency_code:"eur"});
 assert.equal(currentBudget.limit,"0.5");assert.equal(currentBudget.committed,"1.4");assert.equal(currentBudget.reserved,"0");assert.equal(currentBudget.remaining,"0");

 // Native raw totals and the SQL ledger preserve18/20 decimals through reload.
 const precisionCustomer=await customers.createCustomers({email:"approval-precision@example.test"});
 const precisionBuyer=await core.createBuyers({company_id:company.id,customer_id:precisionCustomer.id,role:"employee"});
 const precisionActor=await resolveApprovalActor(container,company.id,precisionCustomer.id);
 const preciseValues=["0.123456789012345678","0.12345678901234567891"],preciseLimit="0.24691357802469135691";
 await service.setMonthlyLimit({company_id:company.id,buyer_id:precisionBuyer.id,currency_code:"eur",limit:preciseLimit});
 const precisionType=await db.raw("select atttypmod from pg_attribute where attrelid='approval_budget'::regclass and attname in ('reserved','committed')");
 assert(precisionType.rows.every((row:{atttypmod:number})=>row.atttypmod===-1),"Ledger numeric columns cannot impose12-place scale");
 for(const [index,value] of preciseValues.entries()) {
  const seeded=await candidate(value,"precision-cart-"+index);
  const resolved=await nativeApprovalPlacementResolver({...fundedInput,cart_id:seeded.cart_id,actor:{type:"customer",id:precisionCustomer.id},customer_id:precisionCustomer.id},{container});
  assert.equal(resolved.amount,value);assert.equal((resolved.snapshot.items as {unit_price:string}[])[0].unit_price,value);
  const placement={...resolved,...precisionActor,snapshot_hash:approvalSnapshotHash(resolved.snapshot),idempotency_key:"precision-"+index};
  const receipt=(await service.preparePlacement(placement))!;
  const held=await db.raw("select reserved::text,raw_reserved->>'value' as raw_reserved from approval_budget where id=?",[receipt.budget_id]);
  assert.equal(held.rows[0].reserved,value);assert.equal(held.rows[0].raw_reserved,value);
  const placed=await orders.createOrders({currency_code:"eur",items:[]});await service.completePlacement({receipt,order_id:placed.id});
 }
 const precisionReload=await service.monthlyAutonomy({company_id:company.id,buyer_id:precisionBuyer.id,currency_code:"eur"});
 assert.equal(precisionReload.limit,preciseLimit);assert.equal(precisionReload.committed,preciseLimit);assert.equal(precisionReload.reserved,"0");assert.equal(precisionReload.remaining,"0");
 // Historical held receipt crosses a UTC month boundary without being re-attributed.
 const historyCustomer=await customers.createCustomers({email:"approval-history@example.test"});
 const historyBuyer=await core.createBuyers({company_id:company.id,customer_id:historyCustomer.id,role:"employee"});
 const historyActor=await resolveApprovalActor(container,company.id,historyCustomer.id);
 const historySeed=await candidate("0.7","historical-native-cart");
 const historicalResolved=await nativeApprovalPlacementResolver({...fundedInput,cart_id:historySeed.cart_id,actor:{type:"customer",id:historyCustomer.id},customer_id:historyCustomer.id},{container});
 assert(historicalResolved.cart_id,"Historical native Cart fixture must retain its Cart ID");
 const historical={...historicalResolved,cart_id:historicalResolved.cart_id,...historyActor,snapshot_hash:approvalSnapshotHash(historicalResolved.snapshot),idempotency_key:"historical-active"};
 await service.setMonthlyLimit({company_id:company.id,buyer_id:historyBuyer.id,currency_code:"eur",limit:"1"});
 const now=new Date(),oldPeriod=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-1,1)).toISOString();
 const historicalBudget="abudget_"+createHash("sha256").update(JSON.stringify([company.id,historyBuyer.id,"eur",oldPeriod])).digest("hex");
 const historicalReceipt={id:"ares_"+randomUUID(),budget_id:historicalBudget,generation:1};
 await db.raw("insert into approval_budget(id,company_id,buyer_id,currency_code,period,reserved,raw_reserved,committed) values(?,?,?,?,?,?,jsonb_build_object('value',?::text,'precision',20),0)",[historicalBudget,company.id,historyBuyer.id,"eur",oldPeriod,"0.7","0.7"]);
 const historicalReservation={...historicalReceipt,cart_id:historical.cart_id,policy_version:1,idempotency_key:historical.idempotency_key,amount:"0.7",snapshot_hash:historical.snapshot_hash,approval_id:null,status:"held",order_id:null};
 await db.raw('insert into approval_reservation(id,budget_id,idempotency_key,data) values(?,?,?,?::jsonb)',[historicalReceipt.id,historicalBudget,historical.idempotency_key,JSON.stringify(historicalReservation)]);
 const historicalStatus=await cartStatus(historical.cart_id,historyCustomer.id);assert.equal(historicalStatus.can_place,true);assert.equal(historicalStatus.amount,"0.7");
 assert.equal(await service.canPlace({...historical,idempotency_key:"native-historical-preflight"}),true);
 assert.deepEqual(await service.preparePlacement(historical),historicalReceipt);
 await service.compensatePlacement({receipt:historicalReceipt});
 const nextMonthReceipt=(await service.preparePlacement(historical))!;
 assert.equal(nextMonthReceipt.generation,2);assert.notEqual(nextMonthReceipt.budget_id,historicalBudget);
 await service.compensatePlacement({receipt:historicalReceipt});
 const historyOrder=await orders.createOrders({currency_code:"eur",items:[]});
 await service.completePlacement({receipt:nextMonthReceipt,order_id:historyOrder.id});
 const historyBudgets=await db.raw('select period,reserved::text,committed::text from approval_budget where buyer_id=? order by period',[historyBuyer.id]);
 assert.equal(historyBudgets.rows.length,2);assert.equal(Number(historyBudgets.rows[0].committed),0);assert.equal(Number(historyBudgets.rows[1].committed),0.7);

 // Exercise the shipped migration SQL against actual legacy numeric(40,12) rows.
 const migrationPath=join(dirname(localRequire.resolve("@mantajs/approvals/package.json")),".medusa/server/src/modules/approval/migrations/Migration20261213014000ApprovalsExactMoneyV1.js");
 const ExactMigration=localRequire(migrationPath).Migration20261213014000ApprovalsExactMoneyV1;
 const migration=new ExactMigration(undefined,undefined);await migration.up();const migrationSQL=migration.getQueries();
 const setupLegacy=async(tx:any,conflict=false)=>{
  await tx.raw('create temporary table approval_policy(id text primary key,"limit" numeric(40,12),raw_limit jsonb) on commit drop');
  await tx.raw('create temporary table approval_budget(id text primary key,reserved numeric(40,12),raw_reserved jsonb,committed numeric(40,12),raw_committed jsonb) on commit drop');
  const values=["0","0.123456789012345678","0.12345678901234567891"];
  for(const [index,value] of values.entries()){
   await tx.raw('insert into approval_policy values(?,?::numeric,jsonb_build_object(\'value\',?::text))',["p"+index,value,conflict&&index===2?"99":value]);
   await tx.raw('insert into approval_budget values(?,?::numeric,jsonb_build_object(\'value\',?::text),?::numeric,jsonb_build_object(\'value\',?::text))',["b"+index,value,value,value,value]);
  }
  return values;
 };
 await db.transaction(async(tx:any)=>{const values=await setupLegacy(tx);for(const sql of migrationSQL)await tx.raw(sql);
  for(let replay=0;replay<2;replay++){const policies=(await tx.raw('select trim_scale("limit")::text as value from pg_temp.approval_policy order by id')).rows;const budgets=(await tx.raw('select trim_scale(reserved)::text as reserved,trim_scale(committed)::text as committed from pg_temp.approval_budget order by id')).rows;
   assert.deepEqual(policies.map((row:any)=>row.value),values);assert.deepEqual(budgets.map((row:any)=>row.reserved),values);assert.deepEqual(budgets.map((row:any)=>row.committed),values);for(const sql of migrationSQL)await tx.raw(sql);}
 });
 await db.transaction(async(tx:any)=>{await setupLegacy(tx,true);await assert.rejects(tx.transaction(async(nested:any)=>{for(const sql of migrationSQL)await nested.raw(sql);}),/raw and numeric history conflict/);
  const row=(await tx.raw('select "limit"::text as value,raw_limit->>\'value\' as raw from pg_temp.approval_policy where id=\'p2\'')).rows[0];assert.equal(row.value,"0.123456789012");assert.equal(row.raw,"99");
 });
 console.log("APPROVAL_LEGACY_EXACT_REPAIR_CONFLICT_REPLAY_PASS");
 const directory=await service.pageApprovals({company_id:company.id,status:"approved"},{limit:1,offset:0,order:"-amount",q:"Native approval"});
 assert(directory.count>=1);assert.equal(directory.rows.length,1);assert.equal(directory.rows[0].company_id,company.id);
 const emptyPage=await service.pageApprovals({company_id:company.id,status:"approved"},{limit:1,offset:100000,order:"-created_at"});assert.equal(emptyPage.rows.length,0);assert(emptyPage.count>=1);
 const policies=await service.pagePolicies({company_id:company.id,buyer_id:precisionBuyer.id},{limit:20,offset:0,order:"-created_at"});assert.equal(policies.rows[0].exact_limit,preciseLimit);
 console.log("APPROVAL_NATIVE_PAGINATION_EXACT_POLICY_PASS");
 const claims=await Promise.all([service.claimOutbox(),service.claimOutbox()]);const allClaims=claims.flat();assert(allClaims.length>0);assert.equal(new Set(allClaims.map((row:any)=>row.id)).size,allClaims.length);
 for(const row of allClaims)await service.failOutboxSubmission(row.id,row.claim_token!,"provider");
 await db.raw("update approval_outbox set next_attempt_at=now() where status='pending'");
 const {dispatchApprovalNotifications}=localRequire("@mantajs/approvals/notifications");
 const firstDispatch=await dispatchApprovalNotifications(container);assert(firstDispatch.deferred>=1,"Capture provider intentionally fails its first attempt");
 const retry=(await db.raw("select last_error from approval_outbox where status='pending'")).rows;assert(retry.every((row:any)=>row.last_error==="provider"));
 await db.raw("update approval_outbox set next_attempt_at=now() where status='pending'");
 await dispatchApprovalNotifications(container);assert.equal((await service.pendingOutbox()).length,0);
 const sent=(await db.raw("select status from approval_outbox")).rows;assert(sent.every((row:any)=>row.status==="sent"));
 const captured=(await readFile(process.env.APPROVAL_CAPTURE_PATH!,"utf8")).trim().split("\n").map(line=>JSON.parse(line));
 assert(captured.every((row:any)=>row.content?.html&&row.content?.text&&row.content?.subject));
 assert(captured.some((row:any)=>row.to===adminCustomer.email));assert(captured.some((row:any)=>row.to===employeeCustomer.email));
 assert(captured.every((row:any)=>row.content.text.includes("/business-approvals?company_id=")));
 const ids=captured.map((row:any)=>row.id);assert.equal(ids.length-new Set(ids).size,1,"Native retry reuses the initial provider notification ID");
 assert.equal((await dispatchApprovalNotifications(container)).submitted,0);
 const automatic=await candidate("2","workflow-notification");
 const {createApprovalsWorkflow}=localRequire("@mantajs/approvals/workflows");await createApprovalsWorkflow(container).run({input:automatic});
 assert.equal((await service.pendingOutbox()).length,0,"Workflow wakes dispatch only after the request/outbox transaction commits");
 console.log("APPROVAL_NATIVE_CAPTURE_RETRY_CLAIM_WORKFLOW_PASS");

 const retryCandidate=await candidate("3","bounded-retry");const retryRequest=await service.requestApproval(retryCandidate);
 const configuredURL=process.env.MANTA_APPROVALS_STOREFRONT_URL;delete process.env.MANTA_APPROVALS_STOREFRONT_URL;
 assert.equal((await dispatchApprovalNotifications(container)).deferred,1);
 let retryRow=(await db.raw('select * from approval_outbox where approval_id=?',[retryRequest.id])).rows[0];assert.equal(retryRow.last_error,"configuration");assert.equal(retryRow.status,"pending");
 await db.raw('update approval_outbox set attempts=7,next_attempt_at=now() where id=?',[retryRow.id]);
 await dispatchApprovalNotifications(container);retryRow=(await db.raw('select * from approval_outbox where id=?',[retryRow.id])).rows[0];assert.equal(retryRow.status,"failed");assert.equal(retryRow.attempts,8);assert.equal((await service.claimOutbox()).length,0);
 process.env.MANTA_APPROVALS_STOREFRONT_URL=configuredURL;
 const totalBefore=retryRow.total_attempts;assert.equal((await service.retryApprovalNotifications(retryRequest.id)).queued,1);
 const jobPath=join(dirname(localRequire.resolve("@mantajs/approvals/package.json")),".medusa/server/src/jobs/approval-notifications.js");
 const {JobLoader}=localRequire("@medusajs/framework/jobs");await new JobLoader(dirname(jobPath),container).load();
 const job=localRequire(jobPath);assert.equal(job.config.name,"manta-approval-notifications");assert.equal(job.config.schedule,"* * * * *");await job.default(container);
 retryRow=(await db.raw('select * from approval_outbox where id=?',[retryRow.id])).rows[0];assert.equal(retryRow.status,"sent");assert.equal(retryRow.total_attempts,totalBefore+1);assert.equal(retryRow.attempts,1);assert.equal((await service.retryApprovalNotifications(retryRequest.id)).queued,0);
 const expiredRequest=await service.requestApproval(await candidate("4","expired-final-lease"));const [expiredClaim]=await service.claimOutbox();assert.equal(expiredClaim.approval_id,expiredRequest.id);
 await db.raw("update approval_outbox set attempts=8,lease_expires_at=now()-interval '1 second' where id=?",[expiredClaim.id]);assert.equal((await service.claimOutbox()).length,0);
 const expiredRow=(await db.raw('select status,last_error from approval_outbox where id=?',[expiredClaim.id])).rows[0];assert.equal(expiredRow.status,"failed");assert.equal(expiredRow.last_error,"lease");assert.equal(await service.markOutboxSubmitted(expiredClaim.id,expiredClaim.claim_token!),false);
 await service.retryApprovalNotifications(expiredRequest.id);await job.default(container);assert.equal((await service.pendingOutbox()).length,0);
 console.log("APPROVAL_NATIVE_BOUNDED_RETRY_LEASE_MANUAL_JOBLOADER_PASS");

 // Apply the shipped additive migration to genuine legacy-shape SQL rows.
 const ResourceMigration=localRequire(join(dirname(localRequire.resolve("@mantajs/approvals/package.json")),".medusa/server/src/modules/approval/migrations/Migration20261213052000ApprovalsResourcesV1.js")).Migration20261213052000ApprovalsResourcesV1;
 const resourceMigration=new ResourceMigration(undefined,undefined);await resourceMigration.up();
 await db.transaction(async(tx:any)=>{
  await tx.raw("create temporary table approval(id text primary key,cart_id text not null,company_id text not null,status text not null,consumed_order_id text null,data jsonb not null,deleted_at timestamptz null) on commit drop");
  await tx.raw("create temporary table approval_status(id text primary key,cart_id text not null unique,status text not null,deleted_at timestamptz null) on commit drop");
  await tx.raw("create temporary table approval_outbox(id text primary key,approval_id text not null,status text not null,attempts integer not null) on commit drop");
  await tx.raw("create temporary table approval_reservation(id text primary key,data jsonb not null,deleted_at timestamptz null) on commit drop");
  const legacy={cart_id:"legacy-cart",snapshot:{items:[{title:"Historical item",quantity:1,unit_price:"0.12345678901234567891"}]},snapshot_hash:"legacy-frozen-hash",resource_other_history:"preserve"};
  const legacyReceipt={cart_id:"legacy-cart",generation:7,amount:"0.12345678901234567891",status:"held",snapshot_hash:"legacy-frozen-hash"};
  await tx.raw("insert into approval(id,cart_id,company_id,status,data) values('legacy-request','legacy-cart','legacy-company','approved',?::jsonb)",[JSON.stringify(legacy)]);
  await tx.raw("insert into approval_status values('legacy-status','legacy-cart','approved',null)");
  await tx.raw("insert into approval_outbox values('legacy-event','legacy-request','sent',3)");
  await tx.raw("insert into approval_reservation values('legacy-receipt',?::jsonb,null)",[JSON.stringify(legacyReceipt)]);
  for(const sql of resourceMigration.getQueries())await tx.raw(sql);
  const migrated=(await tx.raw("select * from pg_temp.approval")).rows[0];assert.equal(migrated.resource_type,"cart");assert.equal(migrated.resource_id,"legacy-cart");assert.equal(migrated.cart_id,"legacy-cart");assert.deepEqual(migrated.data,legacy);
  const status=(await tx.raw("select * from pg_temp.approval_status")).rows[0];assert.equal(status.id,"legacy-status");assert.equal(status.status,"approved");assert.equal(status.resource_type,"cart");assert.equal(status.resource_id,"legacy-cart");
  const outbox=(await tx.raw("select * from pg_temp.approval_outbox")).rows[0];assert.equal(outbox.status,"sent");assert.equal(outbox.attempts,3);assert.deepEqual(outbox.resource_reference,{type:"cart",id:"legacy-cart"});
  assert.deepEqual((await tx.raw("select data from pg_temp.approval_reservation")).rows[0].data,legacyReceipt);
  await tx.raw("insert into approval(id,cart_id,company_id,status,data,resource_type,resource_id) values('draft-request',null,'legacy-company','pending','{}'::jsonb,'draft_order','legacy-cart')");
  assert.equal((await tx.raw("select count(*)::int as count from pg_temp.approval")).rows[0].count,2,"Same textual Cart/Draft ID is a distinct typed resource");
 });
 console.log("APPROVAL_RESOURCE_LEGACY_CART_HISTORY_PRESERVED_PASS");
 await writeFile(statePath,JSON.stringify({buyer:employee.id,approval:request.id,order:approvedOrder.id}));
 console.log("APPROVAL_NATIVE_FRESH_PASS");
}
