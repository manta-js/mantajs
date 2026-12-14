import test from "node:test";
import assert from "node:assert/strict";
import { addonCapabilities } from "../src/lib/addon-capabilities.ts";
function fixture(registrations = [], features = []) {
  return {
    hasRegistration: (name) => registrations.includes(name),
    resolve(name) {
      if (name === "b2b_core") return { extensions: { list: () => features } };
      if (registrations.includes(name)) return {};
      throw new Error(`Not registered:${name}`);
    },
  };
}
test("absent plugins never import optional packages and report unavailable", async () => {
  const result = await addonCapabilities(fixture(), () => {
    throw new Error("Must not import absent package");
  });
  for (const key of ["purchaseRules", "companyCredit", "bankTransfer"])
    assert.equal(result[key].canInitiate, false);
  assert.equal(result.bankTransfer.registered, false);
});
test("loaded module and persistent feature setting govern capability", async () => {
  const scope = fixture(
    ["purchase_rules", "companyCredit"],
    [
      {
        id: "purchase-rules.minimum",
        feature: { key: "purchase-rules", isEnabled: async () => false },
      },
      {
        id: "company-credit",
        feature: { key: "company-credit", isEnabled: async () => true },
      },
    ],
  );
  const result = await addonCapabilities(scope);
  assert.deepEqual(result.purchaseRules, {
    installed: true,
    read: true,
    enabled: false,
    canInitiate: false,
  });
  assert.equal(result.companyCredit.canInitiate, true);
});
test("Bank requires actual native configuration, not package presence", async () => {
  const scope = fixture(
    ["bank_transfer"],
    [
      {
        id: "bank-transfer",
        feature: { key: "bank-transfer", isEnabled: () => false },
      },
    ],
  );
  const result = await addonCapabilities(scope, (id) => {
    assert.equal(id, "@mantajs/bank-transfer/lib/capabilities");
    return {
      getBankCapabilities: async () => ({
        registered: true,
        enabled: true,
        configured: false,
        available: false,
        provider_ids: ["pp_bank-transfer_bank"],
      }),
    };
  });
  assert.equal(result.bankTransfer.installed, true);
  assert.equal(result.bankTransfer.configured, false);
  assert.equal(result.bankTransfer.canInitiate, false);
});
test("registered module and settings failures propagate, never treated as absence", async () => {
  await assert.rejects(
    () =>
      addonCapabilities({
        hasRegistration: () => true,
        resolve(name) {
          if (name === "b2b_core") return { extensions: { list: () => [] } };
          throw new Error("Module failed");
        },
      }),
    /Module failed/,
  );
  await assert.rejects(
    () =>
      addonCapabilities(
        fixture(
          ["purchase_rules"],
          [
            {
              id: "r",
              feature: {
                key: "purchase-rules",
                isEnabled: async () => {
                  throw new Error("Settings unavailable");
                },
              },
            },
          ],
        ),
      ),
    /Settings unavailable/,
  );
});

test('partial registration is a configuration error rather than an absent feature',async()=>{
 await assert.rejects(()=>addonCapabilities(fixture(['purchase_rules'],[])),/registrations disagree/)
 await assert.rejects(()=>addonCapabilities(fixture([],[{id:'p',feature:{key:'purchase-rules'}}])),/registrations disagree/)
})

test('Documents availability follows its generic module registration without a Core extension',async()=>{
 const loaded=await addonCapabilities(fixture(['manta_documents'],[]))
 assert.deepEqual(loaded.documents,{installed:true,read:true,canInitiate:true})
 const absent=await addonCapabilities(fixture())
 assert.deepEqual(absent.documents,{installed:false,read:false,canInitiate:false})
 const broken=fixture(['manta_documents'],[])
 const resolve=broken.resolve
 broken.resolve=name=>{if(name==='manta_documents')throw new Error('Documents unavailable');return resolve(name)}
 await assert.rejects(()=>addonCapabilities(broken),/Documents unavailable/)
})
