import test from "node:test";
import assert from "node:assert/strict";
import { confirmProposition } from "../../src/negotiation/workflows/confirm";
import { holdsPropositionLease } from "../../src/negotiation/lib/lease";
import { fakePg } from "./fake-pg";

test("authoritative confirmation refuses pending changes under its lease before finance or conversion", async () => {
  for (const pending of ["pending", "requested"]) {
    let checked = false;
    const scope = { resolve(key: string) {
      if (key === "__pg_connection__") return fakePg();
      if (key === "b2b_proposition_management") return {
        negotiationFeatures:new Set(["quotation"]),
        retrieveProposition:async()=>({id:"rfq",origin:"customer",draft_order_id:"draft",status:"published",revision:1})
      };
      if (key === "order") return {listOrderChanges:async(filter:any)=>{
        assert.equal(holdsPropositionLease("rfq"),true);
        assert.deepEqual(filter,{order_id:"draft",status:["pending","requested"]});
        checked=true; return [{status:pending}];
      }};
      throw new Error(`Unexpected effect before pending guard: ${key}`);
    }};
    await assert.rejects(confirmProposition(scope as any,{proposition_id:"rfq",order_id:"draft",customer_id:"buyer"} as any),/editing|pending/i);
    assert.equal(checked,true);
  }
});
