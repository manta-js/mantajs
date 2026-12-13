import assert from "node:assert/strict";
import { test } from "node:test";
import { guardCoreWorkflowMutation } from "../src/lib/workflow-http";
import { guardCartLineItemIntentRunner } from "../../create-manta-app/application/apps/backend/src/api/middlewares/cart-line-item-intents";

for (const [label, guard] of [["Core", guardCoreWorkflowMutation], ["backend without Core", guardCartLineItemIntentRunner]] as const)
  for (const id of ["manta-company-cart-line-item-intent-v1", "manta-native-cart-line-item-intent-v1"])
    for (const action of ["run", "steps/success", "steps/failure"])
      test(`${label} refuses generic ${action} for ${id}`, () => {
        let continued = false;
        assert.throws(() => guard({ method: "POST", originalUrl: `/admin/workflows-executions/${id}/${action}` } as any, {} as any, () => { continued = true; }), (error: any) => ["forbidden", "not_allowed"].includes(error.type));
        assert.equal(continued, false);
      });
for (const [label, guard] of [["Core", guardCoreWorkflowMutation], ["backend without Core", guardCartLineItemIntentRunner]] as const)
  test(`${label} keeps unrelated custom merchant workflows available`, () => {
    let continued = 0;
    for (const id of ["manta-native-cart-line-item-intent-v1-merchant", "merchant-example"])
      guard({ method: "POST", originalUrl: `/admin/workflows-executions/${id}/run` } as any, {} as any, () => { continued++; });
    assert.equal(continued, 2);
  });
