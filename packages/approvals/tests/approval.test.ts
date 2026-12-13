import {test} from "node:test";
import assert from "node:assert/strict";
import {preparePlacement,completePlacement,compensatePlacement,requestApproval,decideApproval,periodOf,amount,decimal,canPlace} from "../src/lib/flow";
import type {ApprovalPort,Policy,Budget,Reservation,Approval,Outbox,Placement} from "../src/lib/types";
function harness(limit="0") {
 let seq=0;let budget:Budget={id:"budget",company_id:"A",buyer_id:"buyer",currency_code:"eur",period:"2026-12-01T00:00:00.000Z",reserved:"0",committed:"0"};
 const policy:Policy={id:"policy",company_id:"A",buyer_id:"buyer",currency_code:"eur",limit,version:1};
 const reservations=new Map<string,Reservation>();const approvals=new Map<string,Approval>();const events=new Map<string,Outbox>();
 const port:ApprovalPort={policy:async()=>({...policy}),budget:async()=>({...budget}),saveBudget:async v=>{budget={...v};},reservation:async key=>[...reservations.values()].find(x=>x.idempotency_key===key),reservationById:async id=>reservations.get(id),reservationForSnapshot:async hash=>[...reservations.values()].find(x=>x.snapshot_hash===hash && x.status!=="released"),cartReservation:async cart=>[...reservations.values()].find(x=>x.cart_id===cart && x.status!=="released"),saveReservation:async v=>{reservations.set(v.id,{...v});},approval:async id=>approvals.get(id),cartApproval:async cart=>[...approvals.values()].find(x=>x.cart_id===cart && ["pending","approved"].includes(x.status) && !x.consumed_order_id),saveApproval:async v=>{approvals.set(v.id,{...v});},outbox:async v=>{events.set(v.id,{...v});},id:()=>`id${++seq}`};
 return {port,policy,reservations,approvals,events,budget:()=>budget};
}
const input:Placement={company_id:"A",buyer_id:"buyer",customer_id:"customer",role:"employee",cart_id:"cart",currency_code:"eur",amount:"10",snapshot:{items:[{id:"item",quantity:1}],total:"10"},snapshot_hash:"hash1",idempotency_key:"place1"};
test("zero autonomy requires approval while Admin buys directly",async()=>{const h=harness();await assert.rejects(preparePlacement(h.port,input));assert.equal(await preparePlacement(h.port,{...input,role:"admin"}),null);});
test("monthly quota includes held amounts and exact decimals",async()=>{const h=harness("10.01");await preparePlacement(h.port,{...input,amount:"10.01"});assert.equal(h.budget().reserved,"10.01");await assert.rejects(preparePlacement(h.port,{...input,idempotency_key:"place2",cart_id:"another-purchase",amount:"0.01"}));});
test("same Customer in another Company cannot reuse budget",async()=>{const h=harness("100");await assert.rejects(preparePlacement(h.port,{...input,company_id:"B"}));});
test("same key replays once and changed snapshot cannot reuse reservation",async()=>{const h=harness("20");const r=await preparePlacement(h.port,input);assert.deepEqual(await preparePlacement(h.port,input),r);assert.equal(h.budget().reserved,"10");await assert.rejects(preparePlacement(h.port,{...input,snapshot_hash:"changed"}));});
test("commit is idempotent and binds one order",async()=>{const h=harness("20");const r=(await preparePlacement(h.port,input))!;await completePlacement(h.port,r,"order1");await completePlacement(h.port,r,"order1");assert.equal(h.budget().committed,"10");assert.equal(h.budget().reserved,"0");await assert.rejects(completePlacement(h.port,r,"order2"));});
test("compensation releases only its generation and retry reserves again",async()=>{const h=harness("20");const r=(await preparePlacement(h.port,input))!;await compensatePlacement(h.port,r);assert.equal(h.budget().reserved,"0");const next=(await preparePlacement(h.port,input))!;assert.notEqual(next.generation,r.generation);await compensatePlacement(h.port,r);assert.equal(h.budget().reserved,"10");});
test("request grants no access before distinct Company Admin decision",async()=>{const h=harness();const request=await requestApproval(h.port,input);assert.equal(request.status,"pending");await assert.rejects(preparePlacement(h.port,{...input,approval_id:request.id}));await assert.rejects(decideApproval(h.port,{id:request.id,actor:{company_id:"A",buyer_id:"buyer",customer_id:"customer",role:"admin"},status:"approved"}));await assert.rejects(decideApproval(h.port,{id:request.id,actor:{company_id:"B",buyer_id:"admin",customer_id:"other",role:"admin"},status:"approved"}));});
test("approved request exceeds quota only once for exact candidate",async()=>{const h=harness();const request=await requestApproval(h.port,input);await decideApproval(h.port,{id:request.id,actor:{company_id:"A",buyer_id:"admin",customer_id:"other",role:"admin"},status:"approved"});const r=(await preparePlacement(h.port,{...input,approval_id:request.id}))!;await assert.rejects(preparePlacement(h.port,{...input,idempotency_key:"place2",approval_id:request.id}));await completePlacement(h.port,r,"order1");assert.equal(h.approvals.get(request.id)?.consumed_order_id,"order1");});
test("approval cannot survive policy version or cart snapshot changes",async()=>{const h=harness();const r=await requestApproval(h.port,input);await decideApproval(h.port,{id:r.id,actor:{company_id:"A",buyer_id:"admin",customer_id:"other",role:"admin"},status:"approved"});h.policy.version=2;await assert.rejects(preparePlacement(h.port,{...input,approval_id:r.id}));});
test("outbox decision replays do not create duplicate events",async()=>{const h=harness();const r=await requestApproval(h.port,input);const decision={id:r.id,actor:{company_id:"A",buyer_id:"admin",customer_id:"other",role:"admin" as const},status:"approved" as const};await decideApproval(h.port,decision);await decideApproval(h.port,decision);assert.equal(h.events.size,2);});
test("UTC calendar month and exact amount parser",()=>{assert.equal(periodOf(new Date("2026-12-31T23:59:59-02:00")),"2027-01-01T00:00:00.000Z");assert.equal(decimal(amount("0.01")),"0.01");for(const v of ["-1","NaN","1e3","0.000000000000000000001"])assert.throws(()=>amount(v));});

test("Employee cannot decide another request, rejection never authorizes checkout",async()=>{const h=harness();const r=await requestApproval(h.port,input);await assert.rejects(decideApproval(h.port,{id:r.id,actor:{company_id:"A",buyer_id:"other",customer_id:"other",role:"employee"},status:"approved"}));await decideApproval(h.port,{id:r.id,actor:{company_id:"A",buyer_id:"admin",customer_id:"admin",role:"admin"},status:"rejected"});await assert.rejects(preparePlacement(h.port,{...input,approval_id:r.id}));});
test("pending locks checkout even when quota subsequently increases",async()=>{const h=harness();await requestApproval(h.port,input);h.policy.limit="100";await assert.rejects(preparePlacement(h.port,input));});
test("zero total still has no autonomy when monthly limit is zero",async()=>{const h=harness();await assert.rejects(preparePlacement(h.port,{...input,amount:"0"}));});
test("approval is bound to requester, currency, amount and cart",async()=>{const h=harness();const r=await requestApproval(h.port,input);await decideApproval(h.port,{id:r.id,actor:{company_id:"A",buyer_id:"admin",customer_id:"admin",role:"admin"},status:"approved"});for(const changed of [{cart_id:"other"},{amount:"11"},{customer_id:"other"},{currency_code:"usd"}])await assert.rejects(preparePlacement(h.port,{...input,...changed,approval_id:r.id}));});

test("read-only Employee preflight admits recovery of its already held exact candidate",async()=>{const h=harness("10");await preparePlacement(h.port,input);assert.equal(await canPlace(h.port,{...input,idempotency_key:"native-recovery"}),true);assert.equal(h.budget().reserved,"10");assert.equal(await canPlace(h.port,{...input,snapshot_hash:"changed",idempotency_key:"other"}),false);});

test("twenty-decimal autonomy is held and committed exactly",async()=>{
 const value="0.12345678901234567891",h=harness(value);
 const receipt=(await preparePlacement(h.port,{...input,amount:value}))!;
 assert.equal(h.budget().reserved,value);await completePlacement(h.port,receipt,"precise-order");
 assert.equal(h.budget().committed,value);assert.equal(h.budget().reserved,"0");
 await assert.rejects(preparePlacement(h.port,{...input,idempotency_key:"precise-overflow",amount:"0.00000000000000000001"}));
});
test("smallest supported nonzero unit cannot disappear from quota",async()=>{
 const unit="0.00000000000000000001",h=harness("0.00000000000000000002");
 await preparePlacement(h.port,{...input,amount:unit});
 await preparePlacement(h.port,{...input,amount:unit,cart_id:"second-cart",idempotency_key:"second-small-unit"});
 assert.equal(h.budget().reserved,"0.00000000000000000002");
 await assert.rejects(preparePlacement(h.port,{...input,amount:unit,cart_id:"third-cart",idempotency_key:"third-small-unit"}));
});

test("held policy revision changes deny new authorization without releasing the original hold",async()=>{
 const h=harness("20");await preparePlacement(h.port,input);h.policy.version++;
 assert.equal(await canPlace(h.port,input),false);await assert.rejects(preparePlacement(h.port,input));assert.equal(h.budget().reserved,"10");
});
test("a released attempt can retry in the new monthly budget without stale compensation",async()=>{
 const h=harness("20"),old=(await preparePlacement(h.port,input))!;await compensatePlacement(h.port,old);
 await h.port.saveBudget({...h.budget(),id:"new-month-budget",period:"2027-01-01T00:00:00.000Z"});
 const next=(await preparePlacement(h.port,input))!;assert.equal(next.budget_id,"new-month-budget");assert.equal(next.generation,old.generation+1);
 await compensatePlacement(h.port,old);assert.equal(h.budget().reserved,"10");
});
test("a placement key cannot be moved to another cart even with a custom identical snapshot",async()=>{
 const h=harness("20");await preparePlacement(h.port,input);await assert.rejects(preparePlacement(h.port,{...input,cart_id:"another-cart"}));
});
test("an active checkout hold prevents creation of a competing approval request",async()=>{
 const h=harness("20");await preparePlacement(h.port,input);await assert.rejects(requestApproval(h.port,input));assert.equal(h.approvals.size,0);
});
test("a terminal rejected request can be resubmitted once without mutating its snapshot",async()=>{
 const h=harness(),first=await requestApproval(h.port,input);
 await decideApproval(h.port,{id:first.id,actor:{company_id:"A",buyer_id:"admin",customer_id:"admin",role:"admin"},status:"rejected"});
 const next=await requestApproval(h.port,input);assert.notEqual(next.id,first.id);assert.equal(next.status,"pending");
 assert.equal(h.approvals.get(first.id)?.status,"rejected");assert.deepEqual(await requestApproval(h.port,input),next);
});
test("the request retains its exact original policy limit after configuration changes",async()=>{
 const h=harness("5"),request=await requestApproval(h.port,input);h.policy.limit="20";h.policy.version++;
 assert.equal(request.policy_limit,"5");
});
