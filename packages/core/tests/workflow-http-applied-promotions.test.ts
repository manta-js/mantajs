import assert from "node:assert/strict";
import test from "node:test";
import { guardCoreWorkflowMutation } from "../src/lib/workflow-http";

for (const action of ["run", "steps/success", "steps/failure"]) {
  test(`generic HTTP POST ${action} cannot mutate applied Company draft promotion links`, () => {
    let continued = false;
    assert.throws(
      () =>
        guardCoreWorkflowMutation(
          {
            method: "POST",
            originalUrl: `/admin/workflows-executions/b2b-link-applied-draft-promotions/${action}`,
            body: { input: { order_id: "another-company-order" } },
          } as any,
          {} as any,
          () => {
            continued = true;
          },
        ),
      /dedicated B2B or company-scoped API/,
    );
    assert.equal(continued, false);
  });

  test(`nearby custom merchant workflow keeps generic HTTP POST ${action}`, () => {
    let continued = false;
    guardCoreWorkflowMutation(
      {
        method: "POST",
        originalUrl: `/admin/workflows-executions/b2b-link-applied-draft-promotions-merchant/${action}`,
      } as any,
      {} as any,
      () => {
        continued = true;
      },
    );
    assert.equal(continued, true);
  });
}
