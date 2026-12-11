import assert from "node:assert/strict";
import { test } from "node:test";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { guardPurchaseRulesWorkflow } from "../src/lib/workflow-http";

test("generic workflow HTTP cannot impersonate a merchant or read an arbitrary Company cart", () => {
  for (const id of [
    "set-purchase-minimum",
    "evaluate-purchase-minimum",
    "SET-PURCHASE-MINIMUM",
    "%73et-purchase-minimum",
  ]) {
    for (const suffix of ["run", "steps/success", "steps/failure"]) {
      let continued = false;
      assert.throws(
        () =>
          guardPurchaseRulesWorkflow(
            {
              originalUrl: `/admin/workflows-executions/${id}/${suffix}`,
            } as MedusaRequest,
            {} as MedusaResponse,
            () => {
              continued = true;
            },
          ),
        (error: unknown) => (error as { type?: string }).type === "forbidden",
      );
      assert.equal(continued, false);
    }
  }
});
test("unrelated merchant workflows keep their generic runner", () => {
  let calls = 0;
  guardPurchaseRulesWorkflow(
    {
      originalUrl: "/admin/workflows-executions/merchant-custom-export/run",
    } as MedusaRequest,
    {} as MedusaResponse,
    () => {
      calls++;
    },
  );
  assert.equal(calls, 1);
});
