import assert from "node:assert/strict";
import test from "node:test";
import { linkedOrderPayment } from "../../src/negotiation/lib/payment-status";

const scope = {} as any;
const confirmed = { status: "confirmed", order_id: "order_1" };

test("payment display uses the linked native order's status without reinterpreting acceptance", async () => {
  for (const status of ["not_paid", "awaiting", "authorized", "partially_authorized", "captured", "partially_captured", "refunded", "partially_refunded", "canceled", "requires_action"]) {
    const view = await linkedOrderPayment(scope, confirmed, async (_scope, id) => {
      assert.equal(id, "order_1");
      return { id, payment_status: status, payment_collections: [{ provider_data: "private" }], metadata: { secret: true } };
    });
    assert.deepEqual(view, { order_id: "order_1", status });
    assert.equal(JSON.stringify(view).includes("private"), false);
  }
  assert.equal(confirmed.status, "confirmed");
});

test("unconverted and cancelled requests expose no payment state and never query native orders", async () => {
  for (const proposition of [{ status: "published", order_id: "order_1" }, { status: "cancelled", order_id: "order_1" }, { status: "confirmed" }])
    assert.equal(await linkedOrderPayment(scope, proposition, async () => { throw new Error("must not read"); }), null);
});

test("unreadable, mismatched and unknown native payment states remain unavailable rather than paid", async () => {
  for (const read of [
    async () => { throw new Error("native read unavailable"); },
    async () => ({ id: "foreign_order", payment_status: "captured" }),
    async () => ({ id: "order_1", payment_status: "new_native_status" }),
    async () => ({ id: "order_1" }),
  ]) assert.deepEqual(await linkedOrderPayment(scope, confirmed, read), { order_id: "order_1", status: null });
});
