import test from "node:test";
import assert from "node:assert/strict";
import type { MedusaContainer } from "@medusajs/framework/types";
import { purchaseRulesEnabled, setPurchaseRulesEnabled } from "../src/lib/settings";

test("loaded Purchase Rules are active without reading a historical database switch", async () => {
  const scope = { resolve: () => ({ listPurchaseRulesSettings: async () => { throw Error("Legacy setting must not decide composition"); } }) } as unknown as MedusaContainer;
  assert.equal(await purchaseRulesEnabled(scope), true);
});
test("historical Purchase Rules setter refuses instead of changing composition", async () => {
  let writes = 0;
  const scope = { resolve: () => ({ listPurchaseRulesSettings: async () => [], createPurchaseRulesSettings: async () => { writes++; }, updatePurchaseRulesSettings: async () => { writes++; } }) } as unknown as MedusaContainer;
  await assert.rejects(() => setPurchaseRulesEnabled(false, scope), /configuration_managed_in_code/);
  assert.equal(writes, 0);
});
test("an absent Purchase Rules registration remains an error, never a fake disabled state", async () => {
  const scope = { resolve: () => { throw Error("not registered"); } } as unknown as MedusaContainer;
  await assert.rejects(() => purchaseRulesEnabled(scope), /not registered/);
});
