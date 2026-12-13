import test from "node:test";
import assert from "node:assert/strict";
import { confirmProposition } from "../../src/negotiation/workflows/confirm";
import { holdsPropositionLease } from "../../src/negotiation/lib/lease";
import { fakePg } from "./fake-pg";

test("authoritative confirmation refuses pending changes under its lease before finance or conversion", async () => {
  for (const pending of ["pending", "requested"]) {
    let checked = false;
    const scope = { hasRegistration: () => false, resolve(key: string) {
      if ((key === "__pg_connection__" || key === "b2b_proposition_financial_connection")) return fakePg();
      if (key === "b2b_proposition_management") return {
        listPropositionPlacementAttempts: async () => [],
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
    await assert.rejects(confirmProposition(scope as any,{proposition_id:"rfq",order_id:"draft",customer_id:"buyer",revision:1} as any),/editing|pending/i);
    assert.equal(checked,true);
  }
});


test("authoritative confirmation refuses a cancelled RFQ before financial preparation", async () => {
  const scope = { hasRegistration: () => false, resolve(key: string) {
    if ((key === "__pg_connection__" || key === "b2b_proposition_financial_connection")) return fakePg();
    if (key === "b2b_proposition_management") return {
      listPropositionPlacementAttempts: async () => [],
        negotiationFeatures:new Set(["quotation"]),
      retrieveProposition:async()=>({id:"rfq",origin:"customer",draft_order_id:"draft",status:"cancelled",revision:1})
    };
    throw new Error(`Unexpected effect on cancelled RFQ: ${key}`);
  }};
  await assert.rejects(confirmProposition(scope as any,{proposition_id:"rfq",order_id:"draft",customer_id:"buyer",revision:1} as any),/Cannot confirm a cancelled/);
});

test("Employee cannot use authoritative offer confirmation to create an order before approval", async () => {
  const scope = { hasRegistration: () => false, resolve(key: string) {
    if ((key === "__pg_connection__" || key === "b2b_proposition_financial_connection")) return fakePg();
    if (key === "b2b_proposition_management") return {
      listPropositionPlacementAttempts: async () => [],
      negotiationFeatures: new Set(["quotation"]),
      retrieveProposition: async () => ({ id: "rfq", company_id: "company", origin: "customer", draft_order_id: "draft", status: "published", revision: 1 }),
    };
    if (key === "order") return { listOrderChanges: async () => [] };
    if (key === "customer") return { retrieveCustomer: async () => ({ id: "employee" }) };
    if (key === "b2b_core") return {
      retrieveCompany: async () => ({ id: "company", status: "active" }),
      listBuyers: async () => [{ id: "membership", company_id: "company", customer_id: "employee", active: true, role: "employee" }],
    };
    throw new Error(`Unexpected native effect before placement permission: ${key}`);
  }};
  await assert.rejects(confirmProposition(scope as any, { proposition_id: "rfq", order_id: "draft", customer_id: "employee", revision: 1 } as any), /Employee|approval|Company Admin/i);
});
