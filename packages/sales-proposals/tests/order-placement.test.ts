import assert from "node:assert/strict";
import { test } from "node:test";
import { orderPlacement } from "../src/admin/shared/lib/order-placement";

test("order activity starts at conversion and freezes the amount including shipping", () => {
  const at = "2026-12-21T16:13:35.716Z";
  const proposal = { order_id: "o", confirmed_at: at, status: "confirmed", history: [
    { action: "published", order_total: 252 },
    { action: "confirmed", order_total: "262" },
  ] };
  assert.deepEqual(orderPlacement("o", [proposal]), { at, total: 262 });
  assert.equal(orderPlacement("other", [proposal]), undefined);
  assert.equal(orderPlacement("o", [{ ...proposal, status: "published" }]), undefined);
  assert.equal(orderPlacement("o", []), undefined);
  assert.deepEqual(orderPlacement("o", [{ ...proposal, history: [{ action: "confirmed", order_total: 0 }] }]), { at, total: 0 });
});
