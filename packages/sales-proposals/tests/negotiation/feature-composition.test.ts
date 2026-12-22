import assert from "node:assert/strict";
import test from "node:test";
import {
  negotiationFeatures,
  assertNegotiationOrigin,
} from "../../src/negotiation/lib/features";
test("both origins are readable even when creation is disabled", () => {
  const scope = { resolve: () => ({}) };
  assert.deepEqual(negotiationFeatures(scope),{merchant:true,customer:true});
  assertNegotiationOrigin(scope, "merchant");
  assertNegotiationOrigin(scope, "customer");
  assert.throws(()=>assertNegotiationOrigin(scope,"unknown" as any));
});
test("a missing or broken plugin fails closed",()=>{
  assert.throws(()=>negotiationFeatures({resolve:()=>undefined}));
  assert.throws(()=>negotiationFeatures({resolve:()=>{throw Error("broken engine")}}),/broken engine/);
});

test("quote request detail keeps its customer origin for case-insensitive HTTP paths", async () => {
  const { globalProposition } = await import("../../src/negotiation/lib/admin-commercial.ts");
  const proposition = {
    id: "quote_customer",
    origin: "customer",
    stage: "negotiation",
    company_id: "company_a",
  };
  const engine = {
    negotiationFeatures: new Set(["quotation"]),
    retrieveProposition: async () => proposition,
  };
  const scope: any = {
    resolve: (name: string) =>
      name === "b2b_proposition_management"
        ? engine
        : { retrieveCompany: async () => ({ id: "company_a" }) },
  };
  const request = (path: string) =>
    ({ scope, originalUrl: path, params: { id: proposition.id } }) as any;
  assert.equal(
    await globalProposition(
      request("/admin/b2b/sales-proposals/quote_customer"),
    ),
    proposition,
  );
  assert.equal(
    await globalProposition(
      request("/ADMIN/B2B/SALES-PROPOSALS/quote_customer"),
    ),
    proposition,
  );
});
