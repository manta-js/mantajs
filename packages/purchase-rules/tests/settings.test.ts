import test from "node:test";
import assert from "node:assert/strict";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  purchaseRulesEnabled,
  setPurchaseRulesEnabled,
} from "../src/lib/settings";
import { purchaseRulesExtension } from "../src/extensions";
test("feature toggle persists, reads current value and preserves existing policy history", async () => {
  let row: { id: string; enabled: boolean } | undefined;
  const history = [{ rule_key: "r", value: "6" }];
  const svc = {
    listPurchaseRulesSettings: async () => (row ? [row] : []),
    createPurchaseRulesSettings: async (input: typeof row) => {
      row = input;
      return row;
    },
    updatePurchaseRulesSettings: async (input: typeof row) => {
      row = input;
      return row;
    },
  };
  const scope = {
    resolve(key: string) {
      assert.equal(key, "purchase_rules");
      return svc;
    },
  } as unknown as MedusaContainer;
  assert.equal(await purchaseRulesEnabled(scope), true);
  await setPurchaseRulesEnabled(false, scope);
  assert.equal(await purchaseRulesEnabled(scope), false);
  await purchaseRulesExtension().validatePurchase!(
    { operation: "cart.complete", commerce_type: "b2b" } as any,
    { container: scope },
  );
  assert.deepEqual(history, [{ rule_key: "r", value: "6" }]);
  await setPurchaseRulesEnabled(true, scope);
  assert.equal(await purchaseRulesEnabled(scope), true);
});
test("feature setting read failure does not silently turn enforcement off", async () => {
  const scope = {
    resolve() {
      return {
        listPurchaseRulesSettings: async () => {
          throw new Error("database unavailable");
        },
      };
    },
  } as unknown as MedusaContainer;
  await assert.rejects(
    () =>
      purchaseRulesExtension().validatePurchase!(
        { operation: "cart.complete", commerce_type: "b2b" } as any,
        { container: scope },
      ) as Promise<void>,
    /database unavailable/,
  );
});
