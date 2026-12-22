import test from "node:test";
import assert from "node:assert/strict";
import {
  nativeEditRevision,
  assertNativeDraftIdentity,
  nativeEditTransition,
} from "../../src/negotiation/lib/native-edit-policy";
const row = {
  id: "prop_a",
  company_id: "company_a",
  draft_order_id: "order_a",
  revision: 2,
  status: "published",
  history: [],
};
test("native editor refuses missing and stale commercial revisions before native writes", () => {
  assert.equal(
    nativeEditRevision({
      headers: { "x-b2b-proposition-revision": "2" },
    } as any),
    2,
  );
  for (const value of [undefined, "1.2", "0", "NaN"])
    assert.throws(
      () =>
        nativeEditRevision({
          headers: { "x-b2b-proposition-revision": value },
        } as any),
      /revision/i,
    );
  assert.throws(() => nativeEditTransition(row, 1, "user_a"), /changed/);
});
test("native draft identity checks both the native id and durable Company attribution", () => {
  assert.doesNotThrow(() =>
    assertNativeDraftIdentity(row, "order_a", { company_id: "company_a" }),
  );
  assert.throws(
    () =>
      assertNativeDraftIdentity(row, "order_b", { company_id: "company_a" }),
    /not found/i,
  );
  assert.throws(
    () =>
      assertNativeDraftIdentity(row, "order_a", { company_id: "company_b" }),
    /not found/i,
  );
  assert.throws(
    () => assertNativeDraftIdentity(row, "order_a", null),
    /not found/i,
  );
});
test("first native edit invalidates acceptance and increments once, subsequent actions preserve same revision", () => {
  const patch = nativeEditTransition(row, 2, "user_a");
  assert.equal(patch?.status, "draft");
  assert.equal(patch?.revision, 3);
  assert.equal(patch?.history.at(-1).actor_id, "user_a");
  assert.equal(
    nativeEditTransition({ ...row, status: "draft", revision: 3 }, 3, "user_a"),
    null,
  );
  assert.throws(
    () => nativeEditTransition({ ...row, status: "confirmed" }, 2, "user_a"),
    /Cannot edit/,
  );
  assert.throws(
    () => nativeEditTransition({ ...row, status: "withdrawn" }, 2, "user_a"),
    /Cannot edit/,
  );
});


test("opening, staging and cancelling a published native session preserves its commercial revision", () => {
  for (const [operation, method] of [
    ["draft-orders/edit", "POST"], ["draft-orders/edit", "DELETE"],
    ["draft-orders/edit/items", "POST"], ["draft-orders/edit/request", "POST"],
    ["draft-orders/edit/promotions", "DELETE"],
    ["draft-orders/edit/shipping-methods", "POST"],
  ]) {
    assert.equal(nativeEditTransition(row, 2, "user_a", { operation, method }), null);
    assert.throws(() => nativeEditTransition(row, 1, "user_a", { operation, method }), /changed/);
    assert.throws(() => nativeEditTransition({ ...row, status: "cancelled" }, 2, "user_a", { operation, method }), /Cannot edit/);
  }
  assert.equal(nativeEditTransition(row, 2, "user_a", { operation: "draft-orders/edit/confirm", method: "POST" })?.status, "draft");
  assert.equal(nativeEditTransition(row, 2, "user_a", { operation: "draft-orders", method: "POST" })?.revision, 3);
});
