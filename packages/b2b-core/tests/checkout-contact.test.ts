import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assertCheckoutContact,
  checkoutUpdateSchema,
} from "../src/lib/checkout-contact";

test("company checkout requires an explicit valid email and a delivery phone", () => {
  const valid = {
    email: "orders@example.test",
    shipping_address: { phone: "+33 1 23 45 67 89" },
  };
  assert.doesNotThrow(() => assertCheckoutContact(valid));
  for (const email of [undefined, "", "invalid"]) {
    assert.throws(() => assertCheckoutContact({ ...valid, email }), /email/i);
  }
  for (const phone of [undefined, null, "", "   "]) {
    assert.throws(
      () => assertCheckoutContact({ ...valid, shipping_address: { phone } }),
      /phone/i,
    );
  }
});

test("checkout accepts explicit contact and delivery changes without ownership fields", () => {
  assert.equal(
    checkoutUpdateSchema.parse({ email: " buyer@example.test " }).email,
    "buyer@example.test",
  );
  assert.equal(
    checkoutUpdateSchema.parse({ shipping_address: { phone: " +33 123 " } })
      .shipping_address?.phone,
    "+33 123",
  );
  for (const input of [
    {},
    { customer_id: "other" },
    { shipping_address: { id: "foreign-address" } },
    { shipping_address: { phone: " " } },
  ]) {
    assert.equal(checkoutUpdateSchema.safeParse(input).success, false);
  }
});
