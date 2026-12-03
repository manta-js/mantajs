import "reflect-metadata";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";

test("initial order promotion adapter attaches to the actual Medusa 2.23 draft promotion hook", async () => {
  const { nativeInitialOrderPromotions } = await import("../src/compat/native-order-promotions.ts");
  const fromMedusa = createRequire(require.resolve("@medusajs/medusa/core-flows"));
  const entry = fromMedusa.resolve("@medusajs/core-flows");
  const native = fromMedusa(path.join(path.dirname(entry), "draft-order/workflows/refresh-draft-order-adjustments.js"));
  assert.equal(nativeInitialOrderPromotions, native.refreshDraftOrderAdjustmentsWorkflow);
  assert.equal(typeof nativeInitialOrderPromotions.hooks.setPromotionContext, "function");
});

test("all Core commercial hooks register against the actual host workflows", async () => {
  await import("../src/workflows/hooks/commercial.ts");
});
