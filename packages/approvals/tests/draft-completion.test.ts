import {test} from "node:test";
import assert from "node:assert/strict";
import {preparePlacement,completePlacement} from "../src/lib/flow";
import type {ApprovalPort,Budget,Reservation,Placement} from "../src/lib/types";
test("a Draft receipt can commit only its actual native Order ID",async()=>{
 let budget:Budget={id:"budget",company_id:"A",buyer_id:"employee",currency_code:"eur",period:"2026-12-01T00:00:00.000Z",reserved:"0",committed:"0"};
 let saved:Reservation|undefined;
 const port:ApprovalPort={policy:async()=>({id:"policy",company_id:"A",buyer_id:"employee",currency_code:"eur",limit:"500",version:1}),budget:async()=>({...budget}),saveBudget:async row=>{budget=row;},reservation:async()=>saved,reservationById:async()=>saved,reservationForSnapshot:async()=>saved,cartReservation:async()=>undefined,resourceReservation:async()=>saved,cartApproval:async()=>undefined,resourceApproval:async()=>undefined,saveReservation:async row=>{saved=row;},approval:async()=>undefined,saveApproval:async()=>{},outbox:async()=>{},id:()=>"receipt"};
 const input:Placement={company_id:"A",buyer_id:"employee",customer_id:"customer",role:"employee",cart_id:null,resource_reference:{type:"draft_order",id:"native-draft-order"},resource_revision:7,proposition_id:"offer",acceptance_id:"acceptance",currency_code:"eur",amount:"100",snapshot:{total:"100"},snapshot_hash:"hash",idempotency_key:"draft-attempt"};
 const receipt=(await preparePlacement(port,input))!;
 await assert.rejects(completePlacement(port,receipt,"unrelated-order"));
 assert.equal(budget.reserved,"100");assert.equal(budget.committed,"0");
 await completePlacement(port,receipt,"native-draft-order");assert.equal(budget.reserved,"0");assert.equal(budget.committed,"100");
});
