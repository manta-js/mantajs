import assert from "node:assert/strict";
import { test } from "node:test";
import { assertNegotiationInstallation } from "../../src/negotiation/lib/installation";
import registerPolicy from "../../src/negotiation/register-draft-policy";

test("Sales Proposals owns negotiation, independent quotation must be removed",()=>{
  assert.doesNotThrow(()=>assertNegotiationInstallation(["@mantajs/core","@mantajs/sales-proposals"]));
  assert.throws(()=>assertNegotiationInstallation(["@mantajs/core","@mantajs/quotation","@mantajs/sales-proposals"]),/Remove legacy/);
});
test("an upgrade refuses to register the old negotiation owner a second time", () => {
  for (const legacy of ["@b2b/proposition-management", { resolve: "@b2b/proposition-management", options: {} }])
    assert.throws(() => assertNegotiationInstallation(["@mantajs/core", legacy]), /Remove legacy proposal plugins/);
});

test("the installed Core policy permits an ordinary draft and refuses direct conversion of an engaged negotiation", async () => {
  const { withDraftOperationPolicies } = await import("@mantajs/core/lib/draft-operation-policy");
  const { fakePg } = await import("./fake-pg.ts");
  const { ContainerRegistrationKeys } = await import("@medusajs/framework/utils");
  const values = new Map<string, any>();
  let proposition: any = null;
  values.set(ContainerRegistrationKeys.CONFIG_MODULE,{plugins:[]}); values.set("b2b_core",{listOrderContexts:async()=>[]});
  values.set(ContainerRegistrationKeys.PG_CONNECTION, Object.assign(fakePg(),{raw:async()=>({rows:[]})}));
  values.set("b2b_proposition_financial_connection", fakePg());
  values.set("b2b_proposition_management", {
    listPropositions: async () => proposition ? [proposition] : [],
    listCartTransfers: async () => [],
  });
  const scope: any = {
    hasRegistration: (key: string) => values.has(key),
    resolve: (key: string) => values.get(key),
    register: (entries: Record<string, any>) => {
      for (const [key, resolver] of Object.entries(entries)) values.set(key, resolver.resolve());
    },
  };
  registerPolicy({ container: scope });
  const req: any = { scope, params: { id: "order_a" }, method: "POST", originalUrl: "/admin/b2b/draft-orders/order_a/convert-to-order" };
  let calls = 0;
  assert.equal(await withDraftOperationPolicies(req, async () => ++calls), 1);
  proposition = { id: "proposal_a", stage: "negotiation", status: "published" };
  await assert.rejects(() => withDraftOperationPolicies(req, async () => ++calls), /through its negotiation/);
  assert.equal(calls, 1, "A denied bound draft must never invoke its native conversion");
  assert.throws(() => registerPolicy({ container: scope }), /already registered/);
});
