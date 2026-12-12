import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { MedusaModule } from "@medusajs/framework/modules-sdk";
import { cartActivity } from "../src/lib/admin-cart-activity";

test("Cart action endpoint paginates exact owned Cart before bounded permission-aware actor expansion", async t => {
  t.mock.method(MedusaModule, "isInstalled", () => true);
  const calls: any[] = [], graphs: any[] = [];
  const req: any = { params: { id: "cart" }, query: { limit: "2", offset: "2" }, auth_context: { actor_type: "user", actor_id: "merchant" }, rbac_context: { role_ids: ["role"], permissions: ["b2b_company:read", "customer:read"] }, scope: { resolve: (key: string) => key === "b2b_core" ? {
    listCartContexts: async (filter: any) => { calls.push(filter); return [{ cart_id: "cart", company_id: "company" }]; },
    listAndCountCartActivities: async (filter: any, config: any) => { calls.push({ filter, config }); return [[{ id: "event", cart_id: "cart", company_id: "company", action: "items_added", actor_type: "customer", actor_id: "colleague", occurred_at: "2026-12-11T13:00:00Z", details: { quantity: 2, email: "secret" } }, { id: "merchant-event", action: "created", actor_type: "user", actor_id: "private-user", occurred_at: "2026-12-11T12:00:00Z" }], 8]; },
  } : { graph: async (query: any) => { graphs.push(query); return { data: [{ id: "colleague", first_name: "Active", last_name: "Buyer", email: "hidden@example.test" }, { id: "foreign", first_name: "Foreign" }] }; } } } };
  let body: any;
  await cartActivity(req, { json: (value: any) => { body = value; } } as any);
  assert.deepEqual(calls[0], { cart_id: "cart" });
  assert.deepEqual(calls[1].filter, { cart_id: "cart", company_id: "company" });
  assert.equal(calls[1].config.take, 2); assert.equal(calls[1].config.skip, 2);
  assert.equal(body.count, 8); assert.equal(body.offset, 2);
  assert.deepEqual(body.activity[0].actor, { type: "customer", id: "colleague", first_name: "Active", last_name: "Buyer" });
  assert.deepEqual(body.activity[1].actor, { type: "user" });
  assert.deepEqual(graphs[0].filters, { id: ["colleague"] });
  assert.equal(graphs[0].pagination.take, 1);
  assert.doesNotMatch(JSON.stringify(body), /hidden@example|Foreign|secret|private-user/);
  req.rbac_context.permissions = ["b2b_company:read"]; graphs.length = 0;
  await cartActivity(req, { json: (value: any) => { body = value; } } as any);
  assert.deepEqual(body.activity[0].actor, { type: "customer" }); assert.deepEqual(graphs, []);
});
test("Cart action endpoint rejects invalid pagination and a foreign/missing scoped Cart before reading actions", async () => {
  let actionReads = 0;
  const req: any = { params: { id: "cart" }, query: { limit: "51" }, scope: { resolve: () => ({ listCartContexts: async () => [], listAndCountCartActivities: async () => { actionReads++; } }) } };
  await assert.rejects(() => cartActivity(req, {} as any), /pagination/);
  req.query = { limit: "20" };
  await assert.rejects(() => cartActivity(req, {} as any), /Cart not found/);
  assert.equal(actionReads, 0);
});

test("existing committed transfer request keeps its typed requester separate from recovery, without exposing snapshots", async t => {
  t.mock.method(MedusaModule, "isInstalled", () => true);
  const { cartTransferRequestFact } = await import("../src/lib/admin-cart-activity.js");
  let committed = true;
  const req: any = { auth_context: { actor_type: "user", actor_id: "merchant" }, rbac_context: { role_ids: ["role"], permissions: ["b2b_company:read", "user:read"] }, scope: {
    hasRegistration: (key: string) => key === "b2b_proposition_management",
    resolve: (key: string) => key === "b2b_proposition_management" ? { listCartTransfers: async (filter: any, config: any) => {
      assert.deepEqual(filter, { company_id: "company", source_cart_id: "cart", state: "committed" }); assert.equal(config.take, 1);
      assert.ok(!config.select.includes("snapshot"));
      return [{ id: "transfer", company_id: "company", source_cart_id: "cart", state: "committed", actor_type: "user", actor_id: "initiator", created_at: "2026-12-11T12:00:00Z", hold_committed_at: committed ? "2026-12-11T12:05:00Z" : null }];
    } } : { graph: async () => ({ data: [{ id: "initiator", first_name: "Requesting", last_name: "Merchant", email: "secret" }] }) },
  } };
  const fact = await cartTransferRequestFact(req, "company", "cart");
  assert.equal(fact?.kind, "transfer_requested"); assert.equal(fact?.at, "2026-12-11T12:00:00.000Z");
  assert.deepEqual(fact?.actor, { type: "user", id: "initiator", first_name: "Requesting", last_name: "Merchant" });
  assert.ok(!JSON.stringify(fact).includes("secret"));
  committed = false; assert.equal(await cartTransferRequestFact(req, "company", "cart"), null);
});
