import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isReservedInput,
  normalizeStorePath,
  assertCompanyResource,
  hasBuyerAccess,
} from "../src/lib/policy.ts";
test("reserved context cannot be supplied on native Store APIs", () => {
  assert.equal(
    isReservedInput({ metadata: { b2b_context: { company_id: "A" } } }),
    true,
  );
  assert.equal(
    isReservedInput({ additional_data: { b2b: { company_id: "A" } } }),
    true,
  );
  assert.equal(isReservedInput({ metadata: { b2b_company_id: "A" } }), true);
  assert.equal(isReservedInput({ metadata: { note: "hello" } }), false);
});
test("access requires active company and active exact buyer", () => {
  assert.equal(
    hasBuyerAccess(
      { id: "A", status: "active" },
      [{ company_id: "A", customer_id: "alice", active: true }],
      "alice",
    ),
    true,
  );
  assert.equal(
    hasBuyerAccess(
      { id: "A", status: "active" },
      [{ company_id: "B", customer_id: "alice", active: true }],
      "alice",
    ),
    false,
  );
  assert.equal(
    hasBuyerAccess(
      { id: "A", status: "suspended" },
      [{ company_id: "A", customer_id: "alice", active: true }],
      "alice",
    ),
    false,
  );
  assert.equal(
    hasBuyerAccess(
      { id: "A", status: "active" },
      [{ company_id: "A", customer_id: "alice", active: false }],
      "alice",
    ),
    false,
  );
});
test("a company URL cannot claim another company resource", () => {
  assert.doesNotThrow(() => assertCompanyResource("A", { company_id: "A" }));
  assert.throws(() => assertCompanyResource("A", { company_id: "B" }));
  assert.throws(() => assertCompanyResource("A", null));
});

test("native path normalization matches decoded identifiers and trailing slashes without changing identifier case", () => {
  assert.equal(
    normalizeStorePath("/store/carts/%63art_ABC123?fields=id"),
    "/store/carts/cart_ABC123",
  );
  assert.equal(normalizeStorePath("/store/orders/"), "/store/orders");
  assert.equal(
    normalizeStorePath("/STORE/carts/cart_ABC123/"),
    "/STORE/carts/cart_ABC123",
  );
  assert.equal(
    normalizeStorePath("/store/carts/%2563art_ABC123"),
    "/store/carts/%63art_ABC123",
  );
  assert.throws(() => normalizeStorePath("/store/carts/%zz"));
});
