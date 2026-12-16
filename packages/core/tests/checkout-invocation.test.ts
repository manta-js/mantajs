import assert from "node:assert/strict";
import test from "node:test";
import { B2BExtensionRegistry } from "../src/extensions/registry";
import {
  invokeCompanyCheckout,
  checkoutCartFingerprint,
} from "../src/lib/checkout-invocation";
const checked = {
  company_id: "company_a",
  cart_id: "cart_a",
  customer_id: "A",
};
function fixture(allowPlacement = true) {
  const cart: any = {
    id: "cart_a",
    currency_code: "eur",
    customer_id: "B",
    total: 100,
    items: [],
  };
  let refuse = false;
  const seen: any[] = [];
  const service = {
    retrieveCompany: async () => ({
      id: "company_a",
      currency_code: "eur",
      status: "active",
    }),
    listBuyers: async () => [
      { company_id: "company_a", customer_id: "A", active: true, role: "member" },
    ],
    listCartContexts: async () => [
      { company_id: "company_a", customer_id: "B" },
    ],
    extensions: new B2BExtensionRegistry().register({
      id: "checkout-invocation",
      authorizeMemberPlacement: async input =>
        allowPlacement && input.company_id === "company_a" && input.customer_id === "A" && input.actor.type === "customer" && input.actor.id === "A",
      validatePurchase: async input => {
        seen.push(input);
        if (refuse) throw new Error("policy changed");
      },
    }),
  };
  const scope: any = {
    resolve: (key: string) => {
      if (key === "b2b_core") return service;
      if (key === "query")
        return {
          graph: async ({ entity }: any) => ({
            data: entity === "cart" ? [cart] : [],
          }),
        };
      if (key === "customer")
        return { retrieveCustomer: async (id: string) => ({ id }) };
      if (key === "locking") return { acquire: async () => {} };
      throw new Error(`Unexpected dependency ${key}`);
    },
  };
  const envelope = {
    checked,
    owner_id: "server_owner",
    purchase: null,
    cart_fingerprint: checkoutCartFingerprint(cart),
  };
  return {
    cart,
    envelope,
    scope,
    seen,
    refuse: () => {
      refuse = true;
    },
  };
}

test("Member placement refusal stops validation and the native child", async () => {
  const f = fixture(false);
  let native = false;
  await assert.rejects(
    () => invokeCompanyCheckout(f.envelope, f.scope, async () => { native = true; }),
    /Member purchase requires approval/,
  );
  assert.equal(native, false);
  assert.deepEqual(f.seen, []);
});

test("a current policy refusal stops even an already-checkpointed native child", async () => {
  const f = fixture();
  f.refuse();
  let native = false;
  await assert.rejects(
    () =>
      invokeCompanyCheckout(f.envelope, f.scope, async () => {
        native = true;
        return "checkpointed order result";
      }),
    /policy changed/,
  );
  assert.equal(native, false);
  assert.equal(f.seen[0].actor.id, "A");
});
test("a changed cart refuses instead of resuming a native child with a stale query snapshot", async () => {
  const f = fixture();
  f.cart.total = 200;
  let native = false;
  await assert.rejects(
    () =>
      invokeCompanyCheckout(f.envelope, f.scope, async () => {
        native = true;
      }),
    /changed since checkout snapshot/,
  );
  assert.equal(native, false);
});

test("equal cart snapshots still run policies with current A on every invocation", async () => {
  const f = fixture();
  await invokeCompanyCheckout(f.envelope, f.scope, async () => "child");
  await invokeCompanyCheckout(
    JSON.parse(JSON.stringify(f.envelope)),
    f.scope,
    async () => "checkpointed child",
  );
  assert.equal(f.seen.length, 2);
  assert.ok(f.seen.every((p) => p.actor.id === "A"));
});
test("a previously completed cart replays despite old snapshot and new policy refusal", async () => {
  const f = fixture();
  f.refuse();
  f.cart.completed_at = "2026-11-24T00:00:00.000Z";
  const result = await invokeCompanyCheckout(
    f.envelope,
    f.scope,
    async () => "same_order",
  );
  assert.equal(result, "same_order");
  assert.equal(f.seen.length, 0);
});
test("fingerprints normalize serialized DTOs and object key order while retaining nested contact changes", () => {
  const first = {
    when: new Date("2026-11-24T00:00:00Z"),
    total: { toJSON: () => "100" },
    contact: { phone: "123" },
  };
  assert.equal(
    checkoutCartFingerprint(first),
    checkoutCartFingerprint({
      contact: { phone: "123" },
      total: "100",
      when: "2026-11-24T00:00:00.000Z",
    }),
  );
  assert.notEqual(
    checkoutCartFingerprint(first),
    checkoutCartFingerprint({ ...first, contact: { phone: "456" } }),
  );
});
