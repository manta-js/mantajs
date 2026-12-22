import assert from "node:assert/strict";
import test from "node:test";
import {
  assertQuoteInitiation,
  assertQuoteOpen,
  rfqItems,
} from "../../src/negotiation/lib/quote-policy";
test("merchant and customer initiation are independent", () => {
  assert.doesNotThrow(() =>
    assertQuoteInitiation(
      { merchant_initiated: true, customer_initiated: false },
      "merchant",
    ),
  );
  assert.throws(() =>
    assertQuoteInitiation(
      { merchant_initiated: true, customer_initiated: false },
      "customer",
    ),
  );
  assert.doesNotThrow(() =>
    assertQuoteInitiation(
      { merchant_initiated: false, customer_initiated: true },
      "customer",
    ),
  );
  assert.throws(() =>
    assertQuoteInitiation(
      { merchant_initiated: false, customer_initiated: true },
      "merchant",
    ),
  );
});
test("expiration blocks acceptance but confirmed retries remain readable", () => {
  assert.throws(() =>
    assertQuoteOpen(
      { status: "published", expires_at: "2026-01-01T00:00:00Z" },
      new Date("2026-01-02"),
    ),
  );
  assert.doesNotThrow(() =>
    assertQuoteOpen(
      { status: "confirmed", expires_at: "2026-01-01T00:00:00Z" },
      new Date("2026-01-02"),
    ),
  );
  assert.doesNotThrow(() =>
    assertQuoteOpen({ status: "published", expires_at: null }),
  );
});
test("RFQ copies quantities and variants, never customer cart price overrides", () => {
  assert.deepEqual(
    rfqItems({
      items: [
        {
          variant_id: "v1",
          quantity: 3,
          unit_price: 0,
          metadata: { price: 0 },
        },
      ],
    }),
    [{ variant_id: "v1", quantity: 3 }],
  );
  assert.throws(() => rfqItems({ items: [] }));
  assert.throws(() => rfqItems({ items: [{ variant_id: null, quantity: 1 }] }));
  assert.throws(() => rfqItems({ items: [{ variant_id: "v1", quantity: 0 }] }));
});
