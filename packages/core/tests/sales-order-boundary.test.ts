import "reflect-metadata";
import assert from "node:assert/strict";
import {test} from "node:test";
import {asValue,createContainer} from "@medusajs/framework/awilix";
import {prepareSalesOrder} from "../src/sales-scope";
import companyOrderPlaced from "../src/subscribers/company-order-placed";
function fixture(isDraft=false){
 const calls:string[]=[];let fail=false;
 const container=createContainer().register({b2b_core:asValue({listOrderContexts:async()=>[{order_id:"order_a",company_id:"company_a",customer_id:"creator",origin:"store",placed_by_actor_type:"customer",placed_by_actor_id:"finisher"}]}),query:asValue({graph:async()=>({data:[{id:"order_a",is_draft_order:isDraft}]})}),event_bus:asValue({emit:async()=>{calls.push("event")}}),sales_representative:asValue({getFactByKey:async()=>({id:"fact_a",state:"prepared",responsible_user_id:"original_rep"}),prepareFact:async()=>{throw new Error("Attribution must not be re-snapshotted")},commitFact:async(key:string,id:string)=>{assert.equal(key,"order.placed:order_a");assert.equal(id,"order_a");if(fail)throw new Error("Sales storage unavailable");calls.push("commit")}})});
 return{calls,failCommit:()=>{fail=true},args:{event:{name:"order.placed",data:{id:"order_a"}},container}as unknown as Parameters<typeof companyOrderPlaced>[0]};
}
test("native placement commits its original Sales responsibility before forwarding",async()=>{const f=fixture();await companyOrderPlaced(f.args);assert.deepEqual(f.calls,["commit","event"])});
test("an unconverted Draft cannot commit an Order responsibility",async()=>{const f=fixture(true);await assert.rejects(companyOrderPlaced(f.args),/placed native order/i);assert.deepEqual(f.calls,[])});
test("a failed Sales commit leaves native subscriber retryable without forwarding",async()=>{const f=fixture();f.failCommit();await assert.rejects(companyOrderPlaced(f.args),/Sales storage unavailable/);assert.deepEqual(f.calls,[])});
test("Sales prepares native raw total rather than its rounded JSON projection",async()=>{let amount:unknown;const container=createContainer().register({sales_representative:asValue({prepareFact:async(value:{amount:unknown})=>{amount=value.amount}})});await prepareSalesOrder(container as unknown as Parameters<typeof prepareSalesOrder>[0],"order_a","company_a",{total:123456789012345680,raw_total:{value:"123456789012345678.91",precision:20},currency_code:"eur"});assert.equal(amount,"123456789012345678.91")});
test("an unsafe numeric total without native raw precision is refused",async()=>{const container=createContainer().register({sales_representative:asValue({prepareFact:async()=>{throw new Error("No fact may be written")}})});await assert.rejects(()=>prepareSalesOrder(container as unknown as Parameters<typeof prepareSalesOrder>[0],"order_a","company_a",{total:123456789012345680,currency_code:"eur"}),/Invalid commercial amount|Unsafe numeric/i)});
