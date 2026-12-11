import assert from "node:assert/strict";
import { test } from "node:test";
import { companyCartItemsBody } from "../src/lib/company-cart-items";

test("the existing single-variant Company add request remains compatible", () => {
  assert.deepEqual(companyCartItemsBody.parse({ variant_id: "v1", quantity: 6 }), {
    items: [{ variant_id: "v1", quantity: 6 }],
  });
});

test("a batch carries different variants together for product-wide minimum validation", () => {
  const items = [{ variant_id: "v1", quantity: 3 }, { variant_id: "v2", quantity: 3 }];
  assert.deepEqual(companyCartItemsBody.parse({ items }), { items });
});

test("ambiguous, empty, oversized and invalid batches fail before a workflow starts", () => {
  for (const value of [
    { items: [] },
    { variant_id: "v1", quantity: 1, items: [{ variant_id: "v2", quantity: 2 }] },
    { items: [{ variant_id: "v1", quantity: 0 }] },
    { items: [{ variant_id: "v1", quantity: 1.5 }] },
    { items: [{ variant_id: "v1", quantity: 1, unit_price: 0 }] },
    { items: Array.from({ length: 101 }, () => ({ variant_id: "v1", quantity: 1 })) },
  ]) assert.equal(companyCartItemsBody.safeParse(value).success, false);
});
