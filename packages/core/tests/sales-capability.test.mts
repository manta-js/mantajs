import assert from "node:assert/strict";
import test from "node:test";
import { createSalesCapabilityProbe } from "../src/admin/lib/sales-capability.ts";

test("simultaneous absent Sales probes and later screens share only a bounded negative capability", async () => {
  let now = 0, calls = 0;
  const probe = createSalesCapabilityProbe(() => now, 60_000);
  const absent = async () => { calls++; throw Object.assign(Error("Route not found"), { status: 404 }); };
  assert.deepEqual(await Promise.all([probe(absent), probe(absent), probe(absent)]), [false, false, false]);
  assert.equal(calls, 1);
  now = 59_999;
  assert.equal(await probe(absent), false);
  assert.equal(calls, 1);
  now = 60_000;
  assert.equal(await probe(absent), false);
  assert.equal(calls, 2);
});
test("Sales capability never caches a successful actor context or an actor's authorization error", async () => {
  const probe = createSalesCapabilityProbe();
  let calls = 0;
  assert.equal(await probe(async () => { calls++; return { user_id: "merchant_A", restricted: true }; }), true);
  assert.equal(await probe(async () => { calls++; return { user_id: "merchant_B", restricted: false }; }), true);
  for (const status of [401, 403, 500]) {
    assert.equal(await probe(async () => { calls++; throw Object.assign(Error("Actor-specific failure"), { status }); }), true);
    assert.equal(await probe(async () => { calls++; return { user_id: `merchant_after_${status}` }; }), true);
  }
  assert.equal(calls, 8);
});
test("statusCode404 is absence, while a later installed capability is visible after the TTL", async () => {
  let now = 0;
  const probe = createSalesCapabilityProbe(() => now, 5);
  assert.equal(await probe(async () => { throw { statusCode: 404 }; }), false);
  now = 5;
  let calls = 0;
  assert.equal(await probe(async () => { calls++; return { installed: true, user_id: "new_actor" }; }), true);
  assert.equal(calls, 1);
});
