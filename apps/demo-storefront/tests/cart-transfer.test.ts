import assert from "node:assert/strict";
import test from "node:test";
import { clearTransferredCart, transferCurrentCart, type TransferRequest } from "../src/cart-transfer.ts";
const fingerprint = "a".repeat(64);
const key = "transfer-key-00000000000001";
function storage() {
  const values = new Map<string, string>();
  return { getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => { values.set(k, v); },
    removeItem: (k: string) => { values.delete(k); }, values };
}
const completed = () => ({ transfer: { id: "bctr_1", status: "completed" },
  source_cart: { id: "cart_1", purchase_state: "transferred" },
  cart_pointer: { action: "compare_and_clear", cart_id: "cart_1" } });
const run = (request: TransferRequest, state = storage()) => transferCurrentCart({
  companyId: "co_1", cartId: "cart_1", request, storage: state, newKey: () => key,
});

test("only a completed, server-bound transfer permits detachment", async () => {
  const state = storage(); const calls: any[] = [];
  const result = await run(async (...args) => {
    calls.push(args);
    if (args[0].endsWith("/transfer-preview")) return { eligible: true, fingerprint };
    assert.equal(state.values.size, 1, "key persisted before POST");
    return completed();
  }, state);
  assert.equal(result.transfer.status, "completed");
  assert.equal(calls[1][4]["Idempotency-Key"], key);
  assert.deepEqual(calls[1][2], { cart_id: "cart_1", intent: "quote", expected_fingerprint: fingerprint });
  assert.equal(state.values.size, 0);
});
test("a network loss reuses the persisted key and fingerprint after reload", async () => {
  const state = storage(); let previews = 0; const keys: string[] = [];
  const request: TransferRequest = async (path, _m, _b, _v, headers) => {
    if (path.endsWith("/transfer-preview")) { previews++; return { eligible: true, fingerprint }; }
    keys.push(headers!["Idempotency-Key"]);
    if (keys.length === 1) throw new Error("lost response");
    return completed();
  };
  await assert.rejects(run(request, state), /lost response/);
  await run(request, state);
  assert.equal(previews, 1); assert.deepEqual(keys, [key, key]);
});
test("an unfinished transfer keeps its operation and resumes by id", async () => {
  const state = storage(); const paths: string[] = [];
  const request: TransferRequest = async (path) => {
    paths.push(path);
    if (path.endsWith("/transfer-preview")) return { eligible: true, fingerprint };
    if (path.endsWith("/cart-transfers")) return { transfer: { id: "bctr_1", status: "processing" }, cart_pointer: { action: "keep" } };
    return completed();
  };
  assert.equal((await run(request, state)).transfer.status, "processing");
  assert.equal(state.values.size, 1);
  assert.equal((await run(request, state)).transfer.status, "completed");
  assert.equal(paths.at(-1), "/store/b2b/companies/co_1/cart-transfers/bctr_1");
});
test("another cart or company pointer is never removed", () => {
  const pointers = { co_1: "cart_new", co_2: "cart_1" };
  assert.equal(clearTransferredCart(pointers, "co_1", "cart_1"), false);
  assert.deepEqual(pointers, { co_1: "cart_new", co_2: "cart_1" });
  assert.equal(clearTransferredCart(pointers, "co_2", "cart_1"), true);
  assert.deepEqual(pointers, { co_1: "cart_new" });
});
test("ineligible and failed requests preserve the cart and make no replacement", async () => {
  const state = storage(); let posts = 0;
  await assert.rejects(run(async () => { posts++; return { eligible: false }; }, state), /ne peut pas être transféré/);
  assert.equal(posts, 1); assert.equal(state.values.size, 0);
  const request: TransferRequest = async path => {
    if (path.endsWith("/transfer-preview")) return { eligible: true, fingerprint };
    throw Object.assign(new Error("failed"), { data: { source_cart: { id: "cart_1", purchase_state: "open" } } });
  };
  await assert.rejects(run(request, state), /failed/); assert.equal(state.values.size, 0);
});
test("a completed response for the wrong source fails closed", async () => {
  const state = storage();
  await assert.rejects(run(async path => path.endsWith("/transfer-preview")
    ? { eligible: true, fingerprint }
    : { ...completed(), source_cart: { id: "someone_else", purchase_state: "transferred" } }, state), /vérifié/);
  assert.equal(state.values.size, 1);
});
test("storage failure happens before transferring anything", async () => {
  const state = storage(); state.setItem = () => { throw new Error("storage unavailable"); };
  const paths: string[] = [];
  await assert.rejects(run(async path => { paths.push(path); return { eligible: true, fingerprint }; }, state), /storage unavailable/);
  assert.equal(paths.length, 1);
});
