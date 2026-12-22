import assert from "node:assert/strict";
import { test } from "node:test";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { guardOfferDocumentWorkflow } from "../../src/negotiation/lib/workflow-http";

test("generic workflow HTTP cannot impersonate a merchant or read an arbitrary Company cart", () => {
  for (const id of [
    "manta-generate-published-offer-document",
    "manta-generate-published-offer-document-file",
    "MANTA-GENERATE-PUBLISHED-OFFER-DOCUMENT",
    "%6danta-generate-published-offer-document",
  ]) {
    for (const suffix of ["run", "steps/success", "steps/failure"]) {
      let continued = false;
      assert.throws(
        () =>
          guardOfferDocumentWorkflow(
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
  guardOfferDocumentWorkflow(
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
