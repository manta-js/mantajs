import assert from "node:assert/strict";
import { test } from "node:test";
import {
  loadTransferAttempt,
  saveTransferAttempt,
  submitTransferAttempt,
  transferStorageKey,
  type TransferAttempt,
} from "../src/admin/shared/lib/cart-transfer";

test("an interrupted cart preparation preserves its exact request and company scope", async (t) => {
  const values = new Map<string, string>();
  const storage = {
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    getItem: (key: string) => values.get(key) ?? null,
  };
  const original: TransferAttempt = {
    key: "attempt-idempotency-0001",
    companyId: "company_a",
    body: {
      cart_id: "cart_1",
      intent: "prepared_order",
      expected_fingerprint: "abc",
      justification: "Customer asked for merchant preparation",
      customer_id: "customer_a",
    },
  };
  saveTransferAttempt(storage, original);
  const restored = loadTransferAttempt(storage, "company_a", "cart_1")!;
  assert.deepEqual(restored, original);
  assert.equal(loadTransferAttempt(storage, "company_b", "cart_1"), null);
  const calls: RequestInit[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (_input: string, init: RequestInit) => {
      calls.push(init);
      return new Response(
        JSON.stringify({
          transfer: { id: "transfer_1", status: "processing" },
        }),
        { status: 202, headers: { "content-type": "application/json" } },
      );
    },
  );
  await submitTransferAttempt(original);
  await submitTransferAttempt(restored);
  assert.equal(calls[0].body, calls[1].body);
  assert.equal(
    new Headers(calls[0].headers).get("idempotency-key"),
    original.key,
  );
  values.set(
    transferStorageKey("company_b", "cart_1"),
    JSON.stringify(original),
  );
  assert.throws(
    () => loadTransferAttempt(storage, "company_b", "cart_1"),
    /does not match/,
  );
});
test("a known pending transfer is checked by its original scoped ID", async (t) => {
  let request = "";
  t.mock.method(
    globalThis,
    "fetch",
    async (input: string, init: RequestInit) => {
      request = input;
      assert.equal(init.method, undefined);
      assert.equal(init.body, undefined);
      return new Response(
        JSON.stringify({
          transfer: { id: "transfer_1", status: "completed" },
          sales_proposal: { draft_order_id: "order_1" },
        }),
        { headers: { "content-type": "application/json" } },
      );
    },
  );
  const response = await submitTransferAttempt({
    key: "attempt-idempotency-0001",
    companyId: "company_a",
    transferId: "transfer_1",
    body: {
      cart_id: "cart_1",
      intent: "prepared_order",
      expected_fingerprint: "abc",
      justification: "Prepare cart",
    },
  });
  assert.equal(
    request,
    "/admin/b2b/sales-proposals/transfers/transfer_1?company_id=company_a",
  );
  assert.equal(response.sales_proposal.draft_order_id, "order_1");
});
