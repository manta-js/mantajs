import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { Modules } from "@medusajs/framework/utils";
const store = require("../../../src/lib/store");

/** Run after cart-transfer.ts on the same isolated synthetic database. Calls the real
 * Company handlers and native workflows; this does not exercise HTTP authentication
 * middleware or browser storage. The transferred Cart remains an immutable historical
 * source while the same Buyer builds a separate self-service Cart. */
export default async function ({ container }: any) {
  const database = new URL(process.env.DATABASE_URL!);
  assert.equal(database.hostname, "127.0.0.1");
  assert.equal(database.pathname, "/medusa_proposition_cart_transfer");
  const svc = container.resolve("b2b_proposition_management");
  const core = container.resolve("b2b_core");
  const [transfer] = await svc.listCartTransfers(
    { company_id: "xfer_company", state: "committed" },
    { take: 1, order: { created_at: "ASC" } },
  );
  assert.ok(transfer?.settled_at, "a finalized real transfer is required");
  const carts = container.resolve(Modules.CART);
  const source = await carts.retrieveCart(transfer.source_cart_id, {
    relations: ["items"],
  });
  const lines = (cart: any) => cart.items.map((i: any) => ({
    id: i.id, variant_id: i.variant_id, quantity: Number(i.quantity),
  }));
  const originalLines = lines(source);
  const request = (body: any, cartId?: string) => ({
    scope: container,
    params: { company_id: "xfer_company", ...(cartId ? { cart_id: cartId } : {}) },
    auth_context: { actor_id: "xfer_customer", actor_type: "customer" },
    publishable_key_context: { sales_channel_ids: [source.sales_channel_id] },
    body,
  });
  let response: any;
  let status = 200;
  const res: any = {
    status(code: number) { status = code; return this; },
    json(body: any) { response = body; return this; },
  };
  await store.createCart(request({
    region_id: source.region_id,
    sales_channel_id: source.sales_channel_id,
    email: "xfer@example.test",
  }), res);
  assert.equal(status, 201);
  const freshId = response.cart.id;
  assert.notEqual(freshId, source.id);
  assert.equal((await core.getPurchaseState(freshId)).state, "open");
  const item = { variant_id: source.items[0].variant_id, quantity: 1 };
  await store.addItem(request(item, freshId), res);
  assert.equal(response.cart.items.length, 1);
  assert.equal(Number(response.cart.items[0].quantity), 1);
  await assert.rejects(
    () => store.addItem(request(item, source.id), res),
    (error: any) => error.code === "cart_transferred",
  );
  const sourceAfter = await carts.retrieveCart(source.id, { relations: ["items"] });
  assert.deepEqual(lines(sourceAfter), originalLines);
  assert.equal(sourceAfter.completed_at, null);
  assert.equal((await core.getPurchaseState(source.id)).state, "transferred");
  const receipt = {
    source_sha: process.env.SOURCE_SHA ?? "unrecorded",
    source_cart_id: source.id,
    fresh_cart_id: freshId,
    fresh_state: "open",
    fresh_cart_editable: true,
    source_edit_refused: "cart_transferred",
    source_lines_unchanged: true,
    source_completed_at: null,
    scope: "Company handlers/native workflows; no HTTP or browser pointer claim",
  };
  if (process.env.COMMERCIAL_NEW_CART_RECEIPT)
    writeFileSync(process.env.COMMERCIAL_NEW_CART_RECEIPT, JSON.stringify(receipt, null, 2) + "\n");
  console.log(JSON.stringify(receipt));
}
