import { test } from "node:test";
import assert from "node:assert/strict";
import { cartStatus } from "../src/admin/lib/cart-status";

const now = Date.parse("2026-12-18T10:00:00Z");
const cart = { id: "cart", purchase_state: { state: "open" }, updated_at: "2026-12-03T10:00:00Z" };
test("an open cart becomes abandoned at 15 days of inactivity, unless a newer action exists", () => {
  assert.equal(cartStatus(cart, now - 1), "active");
  assert.equal(cartStatus(cart, now), "abandoned");
  assert.equal(cartStatus({ ...cart, last_activity_at: "2026-12-17T10:00:00Z" }, now), "active");
  assert.equal(cartStatus({ ...cart, updated_at: null }, now), "unknown");
});
test("inactivity cannot replace held, transferred or completed states", () => {
  for (const state of ["held", "transferred"]) {
    assert.equal(cartStatus({ ...cart, purchase_state: { state } }, now), state);
  }
  assert.equal(cartStatus({ ...cart, completed_at: cart.updated_at }, now), "completed");
});
