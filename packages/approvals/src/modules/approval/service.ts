import {resourceReference,resourceFields} from "../../lib/resources";
import {createHash,randomUUID} from "node:crypto";
import type {Context} from "@medusajs/framework/types";
import type {EntityManager} from "@medusajs/framework/mikro-orm/postgresql";
import {InjectManager,InjectTransactionManager,MedusaContext,MedusaService,MedusaError} from "@medusajs/framework/utils";
import {Approval as ApprovalModel} from "./models/approval";
import {ApprovalStatus} from "./models/approval-status";
import {ApprovalSettings} from "./models/approval-settings";
import {ApprovalPolicy,ApprovalBudget,ApprovalReservation,ApprovalOutbox} from "./models/runtime";
import {preparePlacement,canPlace,completePlacement,compensatePlacement,requestApproval,decideApproval,periodOf,amount,decimal} from "../../lib/flow";
import type {ApprovalPort,Actor,Placement,Receipt,Approval,Policy,Budget,Reservation,ResourceReference,ResourceIdentity} from "../../lib/types";
type Ctx=Context<EntityManager>;
const key=(parts:unknown[])=>createHash("sha256").update(JSON.stringify(parts)).digest("hex");
type Command={kind:"prepare"|"request";input:Placement}|{kind:"complete"|"compensate";receipt:Receipt;order_id?:string}|{kind:"decide";id:string;actor:Actor;status:"approved"|"rejected"}|{kind:"invalidate";id:string;actor:Actor};
/** Privileged persistence boundary. HTTP and extension adapters MUST resolve active
 * Company membership afresh; never pass a role or monetary amount from client input. */
export default class ApprovalModuleService extends MedusaService({Approval:ApprovalModel,ApprovalStatus,ApprovalSettings,ApprovalPolicy,ApprovalBudget,ApprovalReservation,ApprovalOutbox}) {
 @InjectManager()
 async pageApprovals(filters:Record<string,string>,page:{limit:number;offset:number;order:string;q?:string},@MedusaContext() context:Ctx={}) {
  return this.directoryPage_("approval",filters,page,context);
 }
 @InjectManager()
 async pagePolicies(filters:Record<string,string>,page:{limit:number;offset:number;order:string;q?:string},@MedusaContext() context:Ctx={}) {
  return this.directoryPage_("approval_policy",filters,page,context);
 }
 protected async directoryPage_(table:"approval"|"approval_policy",filters:Record<string,string>,page:{limit:number;offset:number;order:string;q?:string},context:Ctx) {
  const manager=context.transactionManager??context.manager!;
  const clauses=["deleted_at is null"],values:unknown[]=[];
  const allowed=table==="approval"?["id","company_id","buyer_id","status","resource_type"]:["company_id","buyer_id","currency_code"];
  for(const [field,value] of Object.entries(filters)){if(!allowed.includes(field))throw new MedusaError(MedusaError.Types.INVALID_DATA,"Unsupported directory filter");clauses.push(`${field}=?`);values.push(value);}
  if(page.q){if(table!=="approval")throw new MedusaError(MedusaError.Types.INVALID_DATA,"Search unavailable");clauses.push("(id ilike ? escape '!' or resource_id ilike ? escape '!' or (data->'snapshot')::text ilike ? escape '!')");const pattern="%"+page.q.replace(/[!%_]/g,"!$&")+"%";values.push(pattern,pattern,pattern);}
  const field=page.order.replace(/^-/ ,""),direction=page.order.startsWith("-")?"DESC":"ASC";
  if(!(table==="approval"?["created_at","amount","status"]:["created_at"]).includes(field))throw new MedusaError(MedusaError.Types.INVALID_DATA,"Unsupported directory order");
  const sort=field==="amount"?"exact_amount":field;
  const where=clauses.join(" and ");
  // One statement keeps count/page coherent under concurrent decisions.
  const [result]=await manager.execute<{count:number;rows:Record<string,unknown>[]}[]>(`with matched as (select *,${table==="approval_policy"?'"limit"::text as exact_limit':"(data->>'amount')::numeric as exact_amount"} from ${table} where ${where}), paged as (select * from matched order by ${sort} ${direction},id ASC limit ? offset ?) select (select count(*)::int from matched) as count,coalesce((select jsonb_agg(to_jsonb(paged)) from paged),'[]'::jsonb) as rows`,[...values,page.limit,page.offset]);
  return {...result,limit:page.limit,offset:page.offset};
 }
 @InjectManager()
 async preparePlacement(input:Placement,@MedusaContext() context:Ctx={}) {return this.command_({kind:"prepare",input},context) as Promise<Receipt|null>;}
 @InjectManager()
 async canPlace(input:Placement,@MedusaContext() context:Ctx={}) {
  const manager=context.transactionManager??context.manager!;
  const policyId=`apolicy_${key([input.company_id,input.buyer_id,input.currency_code])}`;
  const policy=(await manager.execute<Policy[]>(`select id,company_id,buyer_id,currency_code,"limit"::text,version from approval_policy where id=? and deleted_at is null`,[policyId]))[0]??{id:policyId,company_id:input.company_id,buyer_id:input.buyer_id,currency_code:input.currency_code,limit:"0",version:0};
  const active=await this.activeBudget_(manager,input);
  const period=active?.period??periodOf(new Date()),id=active?.id??`abudget_${key([input.company_id,input.buyer_id,input.currency_code,period])}`;
  const existing=active??(await manager.execute<Budget[]>(`select id,company_id,buyer_id,currency_code,period,reserved::text,committed::text from approval_budget where id=? and deleted_at is null`,[id]))[0];
  const port=this.port_(manager,policy,id);
  return canPlace({...port,budget:async()=>existing??{id,company_id:input.company_id,buyer_id:input.buyer_id,currency_code:input.currency_code,period,reserved:"0",committed:"0"}},input);
 }
 /** Read-only current UTC period: no policy/budget row is created by a status GET. */
 @InjectManager()
 async monthlyAutonomy(input:{company_id:string;buyer_id:string;currency_code:string},@MedusaContext() context:Ctx={}) {
  const manager=context.transactionManager??context.manager!;
  const period=periodOf(new Date());
  const policyId=`apolicy_${key([input.company_id,input.buyer_id,input.currency_code])}`;
  const budgetId=`abudget_${key([input.company_id,input.buyer_id,input.currency_code,period])}`;
  const [policy]=await manager.execute<Policy[]>(`select "limit"::text,version from approval_policy where id=? and deleted_at is null`,[policyId]);
  const [budget]=await manager.execute<Budget[]>(`select reserved::text,committed::text from approval_budget where id=? and deleted_at is null`,[budgetId]);
  const limit=amount(policy?.limit??"0"),committed=amount(budget?.committed??"0"),reserved=amount(budget?.reserved??"0");
  const remaining=limit-committed-reserved;
  return {period,limit:decimal(limit),version:policy?.version??0,committed:decimal(committed),reserved:decimal(reserved),remaining:decimal(remaining>0n?remaining:0n)};
 }
 @InjectManager()
 async requestApproval(input:Placement,@MedusaContext() context:Ctx={}) {return this.command_({kind:"request",input},context) as Promise<Approval>;}
 @InjectManager()
 async decideApproval(input:{id:string;actor:Actor;status:"approved"|"rejected"},@MedusaContext() context:Ctx={}) {return this.command_({kind:"decide",...input},context) as Promise<Approval>;}
 @InjectManager()
 async invalidateApproval(input:{id:string;actor:Actor},@MedusaContext() context:Ctx={}) {return this.command_({kind:"invalidate",...input},context) as Promise<Approval>;}
 @InjectManager()
 async completePlacement(input:{receipt:Receipt;order_id:string},@MedusaContext() context:Ctx={}) {return this.command_({kind:"complete",...input},context);}
 @InjectManager()
 async compensatePlacement(input:{receipt:Receipt},@MedusaContext() context:Ctx={}) {return this.command_({kind:"compensate",...input},context);}
 @InjectManager()
 async assertCartMutable(cart_id:string,@MedusaContext() context:Ctx={}) {return this.assertResourceMutable({type:"cart",id:cart_id},context);}
 @InjectManager()
 async assertResourceMutable(reference:ResourceReference,@MedusaContext() context:Ctx={}) {
  if(!reference||!["cart","draft_order"].includes(reference.type)||typeof reference.id!=="string"||!reference.id)throw new MedusaError(MedusaError.Types.INVALID_DATA,"Purchase resource required");
  const rows=await (context.transactionManager??context.manager!).execute(`select id from approval where resource_type=? and resource_id=? and status in ('pending','approved') and consumed_order_id is null and deleted_at is null`,[reference.type,reference.id]);
  if(rows.length)throw new MedusaError(MedusaError.Types.NOT_ALLOWED,"Purchase approval must be invalidated before mutation");
 }
 @InjectManager()
 async pendingOutbox(@MedusaContext() context:Ctx={}) {
  return (context.transactionManager??context.manager!).execute<import("../../lib/types").Outbox[]>(`select * from approval_outbox where status='pending' and deleted_at is null order by created_at,id limit 50`);
 }
 @InjectTransactionManager()
 async claimOutbox(@MedusaContext() context:Ctx={}) {
  await context.transactionManager!.execute(`update approval_outbox set status='failed',claim_token=null,lease_expires_at=null,last_error='lease',updated_at=now() where status='processing' and lease_expires_at<=now() and attempts>=8 and deleted_at is null`);
  return context.transactionManager!.execute<import("../../lib/types").Outbox[]>(`with candidates as (select id from approval_outbox where deleted_at is null and attempts<8 and ((status='pending' and next_attempt_at<=now()) or (status='processing' and lease_expires_at<=now())) order by created_at,id for update skip locked limit 20) update approval_outbox o set status='processing',attempts=o.attempts+1,total_attempts=o.total_attempts+1,claim_token=gen_random_uuid()::text,lease_expires_at=now()+interval '5 minutes',last_attempt_at=now(),updated_at=now() from candidates c where o.id=c.id returning o.*`);
 }
 @InjectManager()
 async retryApprovalNotifications(approval_id:string,@MedusaContext() context:Ctx={}) {
  const rows=await (context.transactionManager??context.manager!).execute(`update approval_outbox set status='pending',attempts=0,next_attempt_at=now(),last_error=null,updated_at=now() where approval_id=? and status in ('pending','failed') and deleted_at is null returning id`,[approval_id]);
  return {queued:rows.length};
 }
 @InjectManager()
 async renewOutboxLease(id:string,token:string,@MedusaContext() context:Ctx={}) {
  return !!(await (context.transactionManager??context.manager!).execute(`update approval_outbox set lease_expires_at=now()+interval '5 minutes' where id=? and claim_token=? and status='processing' and lease_expires_at>now() returning id`,[id,token])).length;
 }
 @InjectManager()
 async markOutboxSubmitted(id:string,token:string,@MedusaContext() context:Ctx={}) {
  return !!(await (context.transactionManager??context.manager!).execute(`update approval_outbox set status='sent',claim_token=null,lease_expires_at=null,last_error=null,updated_at=now() where id=? and claim_token=? and status='processing' returning id`,[id,token])).length;
 }
 @InjectManager()
 async failOutboxSubmission(id:string,token:string,reason:string,@MedusaContext() context:Ctx={}) {
  const safe=["configuration","scope","recipients","provider","lease"].includes(reason)?reason:"provider";
  await (context.transactionManager??context.manager!).execute(`update approval_outbox set status=case when attempts>=8 then 'failed' else 'pending' end,last_error=?,claim_token=null,lease_expires_at=null,next_attempt_at=now()+least(3600,power(2,attempts-1)*60)*interval '1 second',updated_at=now() where id=? and claim_token=? and status='processing'`,[safe,id,token]);
 }
 @InjectManager()
 async setMonthlyLimit(input:{company_id:string;buyer_id:string;currency_code:string;limit:string},@MedusaContext() context:Ctx={}) {return this.setLimit_(input,context);}
 @InjectTransactionManager()
 protected async setLimit_(input:{company_id:string;buyer_id:string;currency_code:string;limit:string},@MedusaContext() context:Ctx={}) {
  if(!/^[a-z]{3}$/.test(input.currency_code))throw new MedusaError(MedusaError.Types.INVALID_DATA,"Currency required");
  let limit:string;
  try {limit=decimal(amount(input.limit));}catch {throw new MedusaError(MedusaError.Types.INVALID_DATA,"Invalid exact monthly limit");}
  const id=`apolicy_${key([input.company_id,input.buyer_id,input.currency_code])}`;
  // Policy and budget lock order is consistent with every placement transaction.
  await context.transactionManager!.execute(`select pg_advisory_xact_lock(hashtextextended(?,0))`,[id]);
  await context.transactionManager!.execute(`insert into approval_policy(id,company_id,buyer_id,currency_code,"limit",raw_limit,version) values(?,?,?,?,?,jsonb_build_object('value',?::text,'precision',20),1) on conflict(id) do update set "limit"=excluded."limit",raw_limit=excluded.raw_limit,version=approval_policy.version+1,updated_at=now() where approval_policy."limit" is distinct from excluded."limit"`,[id,input.company_id,input.buyer_id,input.currency_code,limit,limit]);
 }
 @InjectTransactionManager()
 protected async command_(command:Command,@MedusaContext() context:Ctx={}) {
  const manager=context.transactionManager!;
  let input:Placement|undefined;let forcedBudget:Budget|undefined;
  if("input" in command)input=command.input;
  else if("receipt" in command) {
   const [budget]=await manager.execute<Budget[]>(`select * from approval_budget where id=? and deleted_at is null`,[command.receipt.budget_id]);
   if(!budget)throw new MedusaError(MedusaError.Types.NOT_FOUND,"Approval budget missing");forcedBudget=budget;
  } else {
   const [row]=await manager.execute<{data:Approval}[]>(`select data from approval where id=? and deleted_at is null`,[command.id]);
   if(!row)throw new MedusaError(MedusaError.Types.NOT_FOUND,"Approval missing");
   input={...row.data,role:"employee",idempotency_key:`decision:${command.id}`};
  }
  const target=input??forcedBudget!;
  const policyId=`apolicy_${key([target.company_id,target.buyer_id,target.currency_code])}`;
  await manager.execute(`select pg_advisory_xact_lock(hashtextextended(?,0))`,[policyId]);
  if(command.kind==="prepare") {
   const [prior]=await manager.execute<(Budget&{reservation_status:string})[]>(`select b.id,b.company_id,b.buyer_id,b.currency_code,b.period,b.reserved::text,b.committed::text,r.data->>'status' as reservation_status from approval_reservation r join approval_budget b on b.id=r.budget_id where r.idempotency_key=? and r.deleted_at is null and b.deleted_at is null`,[command.input.idempotency_key]);
   if(prior) {
    if(prior.company_id!==command.input.company_id || prior.buyer_id!==command.input.buyer_id || prior.currency_code!==command.input.currency_code)throw new MedusaError(MedusaError.Types.NOT_ALLOWED,"Placement key belongs to another Company budget");
    if(prior.reservation_status!=="released")forcedBudget=prior;
   }
  }
  const period=forcedBudget?.period??periodOf(new Date());
  const budgetId=forcedBudget?.id??`abudget_${key([target.company_id,target.buyer_id,target.currency_code,period])}`;
  await manager.execute(`insert into approval_budget(id,company_id,buyer_id,currency_code,period,reserved,committed) values(?,?,?,?,?,0,0) on conflict(id) do nothing`,[budgetId,target.company_id,target.buyer_id,target.currency_code,period]);
  await manager.execute(`select id from approval_budget where id=? for update`,[budgetId]);
  const policy:Policy=(await manager.execute<Policy[]>(`select id,company_id,buyer_id,currency_code,"limit"::text,version from approval_policy where id=? and deleted_at is null`,[policyId]))[0]??{id:policyId,company_id:target.company_id,buyer_id:target.buyer_id,currency_code:target.currency_code,limit:"0",version:0};
  const port=this.port_(manager,policy,budgetId);
  try {
   switch(command.kind) {
    case "prepare":return await preparePlacement(port,command.input);
    case "request":return await requestApproval(port,command.input);
    case "complete":return await completePlacement(port,command.receipt,command.order_id!);
    case "compensate":return await compensatePlacement(port,command.receipt);
    case "decide":return await decideApproval(port,command);
    case "invalidate": {
     const approval=await port.approval(command.id);
     if(!approval || approval.company_id!==command.actor.company_id || (command.actor.role!=="admin" && approval.buyer_id!==command.actor.buyer_id) || approval.reservation_id || approval.consumed_order_id)throw new Error("Approval cannot be invalidated");
     if(approval.status==="invalidated")return approval;
     const next={...approval,status:"invalidated" as const,invalidated_by:command.actor.buyer_id,invalidated_at:new Date().toISOString()};await port.saveApproval(next);await port.outbox({id:`${approval.id}:invalidated`,event:"approval.invalidated",...resourceFields(approval),approval_id:approval.id,company_id:approval.company_id,buyer_id:approval.buyer_id,status:"pending"});return next;
    }
   }
  }catch(error){throw new MedusaError(MedusaError.Types.NOT_ALLOWED,error instanceof Error?error.message:"Approval refused");}
 }
 private async activeBudget_(manager:EntityManager,input:Placement):Promise<Budget|undefined> {
  const reference=resourceReference(input);
  const [budget]=await manager.execute<Budget[]>(`select b.id,b.company_id,b.buyer_id,b.currency_code,b.period,b.reserved::text,b.committed::text from approval_reservation r join approval_budget b on b.id=r.budget_id where b.company_id=? and b.buyer_id=? and b.currency_code=? and b.deleted_at is null and r.deleted_at is null and r.data->>'status' in ('held','committed') and (r.idempotency_key=? or (coalesce(r.data->'resource_reference'->>'type','cart')=? and coalesce(r.data->'resource_reference'->>'id',r.data->>'cart_id')=?)) order by (r.idempotency_key=?) desc,r.created_at desc limit 1`,[input.company_id,input.buyer_id,input.currency_code,input.idempotency_key,reference.type,reference.id,input.idempotency_key]);
  return budget;
 }
 private port_(manager:EntityManager,policy:Policy,budgetId:string):ApprovalPort {
  const read=async<T extends ResourceIdentity>(table:string,id:string):Promise<T|undefined>=>{const [row]=await manager.execute<{data:T}[]>(`select data from ${table} where id=? and deleted_at is null`,[id]);return row?.data?{...row.data,...resourceFields(row.data)}:undefined;};
  const resourceReservation_=async(reference:ResourceReference)=>{const [row]=await manager.execute<{data:Reservation}[]>(`select r.data from approval_reservation r join approval_budget b on b.id=r.budget_id where b.company_id=? and coalesce(r.data->'resource_reference'->>'type','cart')=? and coalesce(r.data->'resource_reference'->>'id',r.data->>'cart_id')=? and r.data->>'status' in ('held','committed') and r.deleted_at is null and b.deleted_at is null order by (r.data->>'status'='committed') desc,r.created_at desc limit 1`,[policy.company_id,reference.type,reference.id]);return row?.data?{...row.data,...resourceFields(row.data)}:undefined;};
  const resourceApproval_=async(reference:ResourceReference)=>{const [row]=await manager.execute<{data:Approval}[]>(`select data from approval where company_id=? and resource_type=? and resource_id=? and status in ('pending','approved') and consumed_order_id is null and deleted_at is null`,[policy.company_id,reference.type,reference.id]);return row?.data?{...row.data,...resourceFields(row.data)}:undefined;};
  return {
   policy:async()=>policy,
   budget:async()=>(await manager.execute<Budget[]>(`select id,company_id,buyer_id,currency_code,period,reserved::text,committed::text from approval_budget where id=?`,[budgetId]))[0],
   saveBudget:async v=>{await manager.execute(`update approval_budget set reserved=?,committed=?,raw_reserved=jsonb_build_object('value',?::text,'precision',20),raw_committed=jsonb_build_object('value',?::text,'precision',20),updated_at=now() where id=?`,[v.reserved,v.committed,v.reserved,v.committed,v.id]);},
   reservation:async key=>{const [row]=await manager.execute<{data:Reservation}[]>(`select data from approval_reservation where idempotency_key=? and deleted_at is null`,[key]);return row?.data?{...row.data,...resourceFields(row.data)}:undefined;},
   reservationById:async id=>read<Reservation>("approval_reservation",id),
   resourceReservation:resourceReservation_,resourceApproval:resourceApproval_,
   cartReservation:cart=>resourceReservation_({type:"cart",id:cart}),
   reservationForSnapshot:async hash=>{const [row]=await manager.execute<{data:Reservation}[]>(`select data from approval_reservation where budget_id=? and data->>'snapshot_hash'=? and data->>'status' in ('held','committed') and deleted_at is null order by created_at desc limit 1`,[budgetId,hash]);return row?.data?{...row.data,...resourceFields(row.data)}:undefined;},
   saveReservation:async v=>{await manager.execute(`insert into approval_reservation(id,budget_id,idempotency_key,data) values(?,?,?,?::jsonb) on conflict(id) do update set budget_id=excluded.budget_id,data=excluded.data,updated_at=now()`,[v.id,v.budget_id,v.idempotency_key,JSON.stringify(v)]);},
   approval:async id=>read<Approval>("approval",id),
   cartApproval:cart=>resourceApproval_({type:"cart",id:cart}),
   saveApproval:async v=>{
    const reference=resourceReference(v);
    await manager.execute(`insert into approval(id,cart_id,resource_type,resource_id,type,status,created_by,handled_by,company_id,buyer_id,consumed_order_id,data) values(?,?,?,?,?,?,?,?,?,?,?,?::jsonb) on conflict(id) do update set status=excluded.status,handled_by=excluded.handled_by,consumed_order_id=excluded.consumed_order_id,data=excluded.data,updated_at=now()`,[v.id,v.cart_id,reference.type,reference.id,v.type,v.status,v.customer_id,v.handled_by,v.company_id,v.buyer_id,v.consumed_order_id,JSON.stringify(v)]);
    await manager.execute(`insert into approval_status(id,cart_id,resource_type,resource_id,status) values(?,?,?,?,?) on conflict(resource_type,resource_id) where deleted_at is null do update set status=excluded.status,updated_at=now()`,[`astat_${key([reference.type,reference.id])}`,v.cart_id,reference.type,reference.id,v.status]);
   },
   outbox:async v=>{await manager.execute(`insert into approval_outbox(id,event,approval_id,company_id,buyer_id,status,resource_reference,resource_revision,proposition_id,acceptance_id) values(?,?,?,?,?,?,?::jsonb,?,?,?) on conflict(id) do nothing`,[v.id,v.event,v.approval_id,v.company_id,v.buyer_id,v.status,JSON.stringify(v.resource_reference??null),v.resource_revision??null,v.proposition_id??null,v.acceptance_id??null]);},
   id:()=>`ares_${randomUUID()}`,
  };
 }
}
