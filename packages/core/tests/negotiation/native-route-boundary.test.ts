import assert from "node:assert/strict";
import { test } from "node:test";
import { propositionGuard } from "../../src/negotiation/lib/guard";

async function route(path: string, stage = "negotiation") {
  let passed = false;
  const req = {
    originalUrl: path,
    method: "POST",
    body: {},
    scope: {
      resolve: () => ({
        listPropositions: async () => [{ stage, status: "published" }],
      }),
    },
  } as any;
  await propositionGuard(req, { setHeader() {} } as any, () => {
    passed = true;
  });
  return passed;
}
test("bound drafts require the dedicated commercial publication handler", async () => {
  assert.equal(
    await route("/admin/b2b/draft-orders/order_test/proposal"),
    true,
  );
  await assert.rejects(
    route("/admin/b2b/draft-orders/order_test"),
    /company proposition/,
  );
  await assert.rejects(
    route("/admin/b2b/draft-orders/order_test/convert-to-order"),
    /company proposition/,
  );
});
test("private preparations retain native edits but cannot bypass commercial conversion", async () => {
  assert.equal(
    await route("/admin/b2b/draft-orders/order_test/edit", "preparation"),
    true,
  );
  await assert.rejects(
    route("/admin/b2b/draft-orders/order_test/convert-to-order", "preparation"),
    /company proposition/,
  );
});
test("case-insensitive native routes cannot bypass preparation conversion policy", async () => {
  await assert.rejects(
    route("/admin/b2b/draft-orders/order_test/CONVERT-TO-ORDER", "preparation"),
    /company proposition/,
  );
});
