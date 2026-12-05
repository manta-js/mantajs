import assert from "node:assert/strict";
import test from "node:test";
import PropositionManagementService from "../../src/modules/b2b-proposition-management/service";

// Exercise the public transactional service methods against a minimal repository adapter.
// PostgreSQL transactions/locking and migration SQL have their own integration proof.
function harness() {
  const tables: Record<string, any[]> = {};
  let serial=0;
  const repository = (name:string) => {
    const rows: Record<string, any>[] = [];
    tables[name] = rows;
    const list=async (filter:any) => rows.filter(row=>Object.entries(filter).every(([k,v])=>Array.isArray(v)?v.includes(row[k]):row[k]===v));
    return { list, create:async (data:any[])=>data.map(d=>{const row={id:`${name}_${++serial}`,revision:1,follow_up_version:1,history:[],...d};rows.push(row);return row;}),
      update:async(data:any[])=>Promise.all(data.map(async({selector,data})=>{const row=(await list(selector))[0];Object.assign(row,data);return row;})) };
  };
  const svc:any=Object.create(PropositionManagementService.prototype);
  svc.baseRepository_={serialize:async(x:any)=>structuredClone(x)};
  svc.__container__=Object.fromEntries(["b2bPropositionService","b2bQuoteMessageService","b2bCommercialEventService","b2bPropositionFollowupEntryService","b2bCartTransferService"].map(n=>[n,repository(n)]));
  const ctx={manager:{},transactionManager:{execute:async()=>[]}};
  return {svc,ctx,tables};
}
const actor={type:"user",id:"u"};
const initial={company_id:"c",customer_id:null,draft_order_id:"o",origin:"merchant",status:"draft",revision:1};
test("public service persists preparation, publication, editing and ordering without replacing the native order",async()=>{
  const {svc,ctx,tables}=harness();
  let p=await svc.createPropositionWithFollowup({proposition:initial,actor},ctx);
  assert.equal(p.stage,"preparation"); assert.equal(p.follow_up_state,"inactive");
  assert.equal(tables.b2bCommercialEventService.length,0);
  const fact=async(update:any,name:string)=>{p=(await svc.applyCommercialFact({id:p.id,company_id:"c",expect:{revision:p.revision,status:p.status},update,fact:name,actor},ctx)).proposition;};
  await fact({status:"published",published_snapshot:{items:[{title:"public"}]}},"published");
  const at=p.engaged_at;
  assert.equal(p.stage,"negotiation"); assert.ok(at);
  const publications=()=>tables.b2bCommercialEventService.filter(e=>e.name==="b2b.proposition.published");
  assert.equal(publications().length,1); assert.equal(publications()[0].payload.revision,1);
  await fact({status:"draft",revision:2,published_snapshot:null},"revision_changed");
  assert.equal(p.stage,"negotiation"); assert.equal(p.engaged_at.getTime(),at.getTime());
  assert.deepEqual(p.published_snapshot,{items:[{title:"public"}]});
  await fact({status:"published",published_snapshot:{items:[{title:"revision 2"}]}},"published");
  assert.equal(publications().length,2);
  assert.deepEqual(Object.keys(publications()[0].payload).sort(),["company_id","customer_id","draft_order_id","origin","proposition_id","revision"]);
  await fact({status:"confirmed",order_id:"o"},"confirmed");
  assert.equal(p.stage,"ordered"); assert.equal(p.order_id,p.draft_order_id);
});
test("service refuses caller-controlled lifecycle, including harmless-looking update",async()=>{
  const {svc,ctx}=harness();
  await assert.rejects(svc.createPropositionWithFollowup({proposition:{...initial,stage:"negotiation"},actor},ctx),/server controlled/);
  await assert.rejects(svc.createPropositionWithFollowup({proposition:{...initial,origin:"customer"},actor},ctx),/authenticated customer/);
  const p=await svc.createPropositionWithFollowup({proposition:initial,actor},ctx);
  await assert.rejects(svc.applyCommercialFact({id:p.id,company_id:"c",fact:null,actor,update:{engaged_at:new Date()}},ctx),/server controlled/);
});

test("customer transfer creation persists negotiation before follow-up finalization",async()=>{
  const {svc,ctx,tables}=harness();
  tables.b2bCartTransferService.push({id:"transfer",company_id:"c",state:"drafted",operation_version:3});
  const result=await svc.commitCartTransfer({id:"transfer",version:3,proposition:{...initial,origin:"customer",customer_id:"cus",status:"requested"}},ctx);
  assert.equal(result.proposition.stage,"negotiation"); assert.ok(result.proposition.engaged_at);
  assert.equal(tables.b2bPropositionFollowupEntryService.length,0);
});
test("creating an already available revision records publication once with safe references",async()=>{
  const {svc,ctx,tables}=harness();
  const p=await svc.createPropositionWithFollowup({proposition:{...initial,status:"published",published_snapshot:{private_working_title:"must not enter event"}},actor},ctx);
  assert.equal(p.stage,"negotiation");
  const publications=tables.b2bCommercialEventService.filter(e=>e.name==="b2b.proposition.published");
  assert.equal(publications.length,1); assert.equal(JSON.stringify(publications[0]).includes("private_working_title"),false);
});


test("public commercial service retains RFQ evidence and closes follow-up on cancellation", async () => {
  const {svc,ctx,tables}=harness();
  // An existing authenticated RFQ, including the initial public request snapshot.
  tables.b2bPropositionService.push({ ...initial, id:"rfq", origin:"customer", customer_id:"buyer", status:"draft", stage:"negotiation", engaged_at:new Date("2026-01-01"), published_snapshot:{total:42}, history:[{action:"requested"}], follow_up_version:1, follow_up_revision:1, follow_up_state:"open", follow_up_action:"prepare_offer" });
  const p=(await svc.applyCommercialFact({id:"rfq",company_id:"c",expect:{revision:1,status:"draft"},update:{status:"cancelled",history:[{action:"requested"},{action:"cancelled",actor_id:"u"}]},fact:"cancelled",actor},ctx)).proposition;
  assert.equal(p.status,"cancelled"); assert.equal(p.stage,"closed"); assert.equal(p.follow_up_state,"closed");
  assert.equal(p.draft_order_id,"o"); assert.deepEqual(p.published_snapshot,{total:42});
  assert.equal(p.history[0].action,"requested");
  await assert.rejects(svc.applyCommercialFact({id:"rfq",company_id:"c",expect:{revision:1,status:"cancelled"},update:{status:"draft",revision:2},fact:"revision_changed",actor},ctx),/Cannot write/);
});
