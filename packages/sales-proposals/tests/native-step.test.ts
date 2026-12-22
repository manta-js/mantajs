import assert from "node:assert/strict";
import test from "node:test";
import { MedusaError } from "@medusajs/framework/utils";
import { runNative } from "../src/negotiation/lib/native-step";

test("reject a non-local transaction before writing a compensation snapshot", async () => {
  const workflow = () => ({ run: async () => ({ transaction: null }) });
  await assert.rejects(
    runNative(workflow as unknown as Parameters<typeof runNative>[0], {}, {
      transactionId: "proposal",
      stepName: "publish",
      attempt: 1,
    }),
    (error: unknown) =>
      error instanceof MedusaError &&
      error.type === MedusaError.Types.UNEXPECTED_STATE &&
      error.message === "Native compensation requires a local Medusa transaction",
  );
});
