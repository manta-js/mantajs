import "@medusajs/medusa/core-flows";
import path from "node:path";
import { createRequire } from "node:module";
import { MedusaError } from "@medusajs/framework/utils";

// Medusa 2.23.1 createOrder uses this hook but does not export its workflow from core-flows.
// Keep this version-bound import private rather than duplicating the native adjustment engine.
const fromMedusa = createRequire(
  require.resolve("@medusajs/medusa/core-flows"),
);
const entry = fromMedusa.resolve("@medusajs/core-flows");
const version = require(
  path.resolve(path.dirname(entry), "../package.json"),
).version;
if (version !== "2.23.1")
  throw new MedusaError(
    MedusaError.Types.UNEXPECTED_STATE,
    `Manta Core's order-promotion adapter requires Medusa 2.23.1; found ${version}`,
  );
export const nativeInitialOrderPromotions = require(
  path.join(
    path.dirname(entry),
    "draft-order/workflows/refresh-draft-order-adjustments.js",
  ),
).refreshDraftOrderAdjustmentsWorkflow;

if (typeof nativeInitialOrderPromotions?.hooks?.setPromotionContext !== "function")
  throw new MedusaError(
    MedusaError.Types.UNEXPECTED_STATE,
    "Medusa 2.23.1 order-promotion workflow is missing its setPromotionContext hook",
  );
