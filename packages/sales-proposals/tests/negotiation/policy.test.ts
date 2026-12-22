import assert from "node:assert/strict";
import test from "node:test";
import {
  assertRevision,
  assertTransition,
  commercialSignature,
  publicSnapshot,
} from "../../src/negotiation/lib/policy";
test("only the exact published revision can confirm", () => {
  assert.doesNotThrow(() => assertRevision({ revision: 2 }, 2));
  assert.throws(() => assertRevision({ revision: 2 }, 1));
  assert.throws(() => assertTransition("changes_requested", "confirm"));
  assert.doesNotThrow(() => assertTransition("published", "confirm"));
  assert.throws(() => assertTransition("confirmed", "edit"));
});
test("commercial signatures detect money, items and address changes but ignore operational status", () => {
  const a = {
    id: "order_1",
    status: "draft",
    total: 100,
    currency_code: "eur",
    items: [{ id: "i1", variant_id: "v1", quantity: 1, unit_price: 100 }],
    shipping_address: { country_code: "fr" },
  };
  assert.equal(
    commercialSignature(a),
    commercialSignature({ ...a, status: "pending" }),
  );
  assert.equal(
    commercialSignature(a),
    commercialSignature({ ...a, credit_line_total: 0 }),
    "Adding a zero native credit field preserves legacy published signatures",
  );
  assert.equal(
    publicSnapshot({ ...a, credit_line_total: 10 }).credit_line_total,
    10,
  );
  assert.notEqual(
    commercialSignature(a),
    commercialSignature({ ...a, credit_line_total: 10 }),
  );
  assert.notEqual(
    commercialSignature(a),
    commercialSignature({ ...a, total: 101 }),
  );
  assert.notEqual(
    commercialSignature(a),
    commercialSignature({ ...a, shipping_address: { country_code: "de" } }),
  );
  assert.notEqual(
    commercialSignature(a),
    commercialSignature({ ...a, items: [{ ...a.items[0], quantity: 2 }] }),
  );
});
test("published projection cannot leak merchant notes or arbitrary metadata", () => {
  const visible = publicSnapshot({
    id: "o",
    total: 100,
    metadata: { internal_secret: "hidden" },
    items: [
      {
        id: "i",
        title: "Product",
        unit_price: 100,
        quantity: 1,
        metadata: { merchant: "hidden" },
        internal_note: "secret",
      },
    ],
    shipping_address: { address_1: "Demo", metadata: { private: "hidden" } },
  });
  assert.equal(visible.metadata, undefined);
  assert.equal(visible.items[0].metadata, undefined);
  assert.equal(visible.items[0].internal_note, undefined);
  assert.equal(visible.shipping_address.metadata, undefined);
  assert.equal(visible.total, 100);
});

test("commercial signature matches native BigNumber totals and their published JSON snapshot", async () => {
  const { BigNumber } = await import("@medusajs/framework/utils");
  const native = {
    id: "order_native",
    total: new BigNumber(187.2),
    subtotal: new BigNumber(172),
    currency_code: "eur",
    items: [
      {
        id: "item_native",
        variant_id: "variant_native",
        quantity: 1,
        unit_price: new BigNumber(80),
        total: new BigNumber(96),
        tax_lines: [],
        adjustments: [],
      },
    ],
  };
  const published = JSON.parse(JSON.stringify(publicSnapshot(native)));
  assert.equal(commercialSignature(native), commercialSignature(published));
});


test("RFQ cancellation closes requested, private and shared revisions irreversibly", () => {
  for (const status of ["requested", "draft", "published", "changes_requested"])
    assert.doesNotThrow(() => assertTransition(status, "cancel"));
  assert.throws(() => assertTransition("confirmed", "cancel"));
  for (const action of ["edit", "publish", "confirm", "withdraw", "reject", "cancel"] as const)
    assert.throws(() => assertTransition("cancelled", action));
});
