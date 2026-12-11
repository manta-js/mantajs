import test from "node:test";
import assert from "node:assert/strict";
import {
  COMPANY_CREDIT_REFERENCE,
  assertCreditLifecycleRegistered,
  assertNoLivePaymentSession,
  ownCreditLines,
  planCreditSelection,
  quoteCartCredit,
} from "../src/lib/cart-credit";

const registeredLifecycle = () => {
  const callbacks = { prepareCheckout() {}, completeCheckout() {}, compensateCheckout() {} };
  return { ...callbacks, list: () => [{ id: "mantajs.company-credit", ...callbacks }] };
};

const own = (id: string, amount: number) => ({
  id,
  amount,
  reference: COMPANY_CREDIT_REFERENCE,
  reference_id: "ccacc_1",
  metadata: null,
});
const foreign = { id: "ccl_promo", amount: 5, reference: "gift_card", reference_id: "gc_1", metadata: null };

test("estimate on 120 available and a 200 cart covers 120 and leaves 80 to pay, without debiting", () => {
  const cart = { total: 200, subtotal: 200, credit_lines: [] };
  assert.deepEqual(quoteCartCredit({ available: 120, cart }), {
    available: 120,
    applicable: 120,
    applied: 0,
    remaining_due: 80,
    merchandise_base: 200,
  });
});

test("estimate on 120 available and a 100 cart covers everything", () => {
  const cart = { total: 100, subtotal: 100, credit_lines: [] };
  const quote = quoteCartCredit({ available: 120, cart });
  assert.equal(quote.applicable, 100);
  assert.equal(quote.remaining_due, 0);
});

test("credit is settlement: merchandise base stays the subtotal even when credit is already applied", () => {
  const cart = { total: 50, subtotal: 150, credit_lines: [own("ccl_1", 100)] };
  const quote = quoteCartCredit({ available: 20, cart });
  assert.equal(quote.merchandise_base, 150);
  assert.equal(quote.applied, 100);
  // Selection is estimate-only: nothing was held, so only the available 20 can cover the 150 due.
  assert.equal(quote.applicable, 20);
  assert.equal(quote.remaining_due, 130);
});

test("only this plugin's credit lines are owned; foreign lines are never selected for removal", () => {
  const lines = [own("ccl_1", 10), foreign];
  assert.deepEqual(ownCreditLines(lines).map((line) => line.id), ["ccl_1"]);
});

test("selection replaces only the own line, holds nothing and keeps foreign lines", () => {
  const cart = { total: 95, subtotal: 200, credit_lines: [own("ccl_1", 100), foreign] };
  assert.deepEqual(planCreditSelection({ checkout_registry: registeredLifecycle(), available: 20, cart, requested: undefined }), {
    delete_line_ids: ["ccl_1"],
    amount: 20,
  });
  assert.deepEqual(planCreditSelection({ checkout_registry: registeredLifecycle(), available: 500, cart, requested: undefined }), {
    delete_line_ids: ["ccl_1"],
    amount: 195,
  });
  // The previous own line is no reserve: requesting beyond available is refused.
  assert.throws(() => planCreditSelection({ checkout_registry: registeredLifecycle(), available: 20, cart, requested: 100 }), /available/);
});

test("selection refuses amounts above payable or available and empty credit", () => {
  const cart = { total: 200, subtotal: 200, credit_lines: [] };
  assert.throws(() => planCreditSelection({ checkout_registry: registeredLifecycle(), available: 120, cart, requested: 150 }), /available/);
  assert.throws(
    () => planCreditSelection({ checkout_registry: registeredLifecycle(), available: 500, cart, requested: 250 }),
    /exceeds the amount due/,
  );
  assert.throws(() => planCreditSelection({ checkout_registry: registeredLifecycle(), available: 0, cart, requested: undefined }), /No company credit/);
  assert.equal(planCreditSelection({ checkout_registry: registeredLifecycle(), available: 120, cart, requested: 40 }).amount, 40);
});

test("credit cannot change a cart whose payment session is live", () => {
  assert.doesNotThrow(() => assertNoLivePaymentSession([{ status: "canceled" }, { status: "error" }]));
  assert.doesNotThrow(() => assertNoLivePaymentSession([]));
  for (const status of ["pending", "requires_more", "authorized", "captured"])
    assert.throws(() => assertNoLivePaymentSession([{ status }]), /payment session/);
});

test("selection refuses old Core or an unregistered/partial company credit lifecycle", () => {
  const hooks = { prepareCheckout() {}, completeCheckout() {}, compensateCheckout() {} };
  const extension = { id: "mantajs.company-credit", ...hooks };
  const valid = { ...hooks, list: () => [extension] };
  assert.doesNotThrow(() => assertCreditLifecycleRegistered(valid));
  for (const registry of [undefined, {}, { list: () => [extension] }, { ...hooks, list: () => [] },
    { ...hooks, list: () => [{ id: "another-extension", ...hooks }] },
    { ...hooks, list: () => [{ id: extension.id, prepareCheckout() {} }] }])
    assert.throws(() => assertCreditLifecycleRegistered(registry), /checkout lifecycle.*registered/i);
});

test("the selection boundary refuses a missing lifecycle before producing a native credit line plan", () => {
  assert.throws(() => planCreditSelection({ available: 120, cart: { total: 200, subtotal: 200, credit_lines: [] }, requested: undefined, checkout_registry: undefined }), /checkout lifecycle.*registered/i);
});
