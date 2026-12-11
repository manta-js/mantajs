import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { MedusaModule } from "@medusajs/framework/modules-sdk";
import { cartDetail } from "../src/lib/admin-carts";
import { cartMilestones } from "../src/lib/admin-cart-activity";
import { cartCheckoutFact } from "../src/lib/admin-cart-checkout";

test("persisted Cart timestamps produce only known milestones and never assign an update actor", () => {
  const rows = cartMilestones({ created_at: "2026-12-11T10:00:00Z", updated_at: "2026-12-11T11:00:00Z" }, { customer_id: "creator", origin: "store" }, { held_at: "2026-12-11T10:30:00Z", released_at: "2026-12-11T10:45:00Z" });
  assert.deepEqual(rows.map(row => row.kind), ["updated", "released", "held", "created"]);
  assert.equal(rows.find(row => row.kind === "created")?.actor_id, "creator");
  assert.equal(rows.find(row => row.kind === "updated")?.actor_id, undefined);
  assert.deepEqual(cartMilestones({ created_at: "invalid", updated_at: null }, {}, {}), []);
  assert.equal(cartMilestones({ created_at: "2026-12-11T10:00:00Z", updated_at: "2026-12-11T10:00:00Z" }, {}, null).length, 1);
});
test("non-Store origins cannot turn their linked Buyer into an asserted creation actor", () => {
  for (const origin of ["admin", "import", "system", "legacy", undefined]) {
    const milestones = cartMilestones({ created_at: "2026-12-11T10:00:00Z" }, { customer_id: "linked-buyer", origin }, null);
    assert.equal(milestones[0].kind, "created");
    assert.equal(milestones[0].actor_id, undefined, String(origin));
  }
});
test("detail keeps the immutable linked Buyer separate from the checkout customer and only attributes Store creation", async t => {
  t.mock.method(MedusaModule, "isInstalled", () => true);
  let body: any;
  const queries: any[] = [];
  const ctx = { cart_id: "cart", company_id: "company", customer_id: "creator", origin: "admin" as string | undefined };
  const svc = { listCartContexts: async () => [ctx], retrieveCompany: async () => ({ id: "company", name: "Atelier" }), getPurchaseState: async () => ({ state: "open" }), listCartActivities: async () => [], listCartHolds: async () => [] };
  const req = { params: { id: "cart" }, auth_context: { actor_type: "user", actor_id: "merchant" }, rbac_context: { role_ids: ["role"], permissions: ["b2b_company:read", "customer:read"] }, scope: { resolve: (key: string) => key === "b2b_core" ? svc : { graph: async (query: any) => {
    queries.push(query);
    return { data: query.entity === "customer" ? [{ id: "creator", first_name: "Original", last_name: "Buyer", email: "creator@example.test", private: "secret" }] : [{ id: "foreign", company_id: "other" }, { id: "cart", customer: { id: "checkout", first_name: "Checkout" }, created_at: "2026-12-11T10:00:00Z", updated_at: "2026-12-11T11:00:00Z" }] };
  } } } } as any;
  await cartDetail(req, { json: (value: any) => { body = value; } } as any);
  assert.deepEqual(body.cart.buyer, { id: "creator", first_name: "Original", last_name: "Buyer", email: "creator@example.test" });
  assert.equal(body.cart.creator, null, "Admin-created Cart does not identify its linked Buyer as author");
  assert.equal(body.cart.customer.id, "checkout");
  assert.equal(body.cart.id, "cart");
  assert.equal(body.cart.last_activity_at, "2026-12-11T11:00:00.000Z");
  assert.equal(body.cart.checkout, null);
  assert.ok(queries[0].fields.includes("items.variant.options.value"));
  assert.deepEqual(queries[1].filters, { id: "creator" });
  assert.equal(JSON.stringify(body).includes("secret"), false);
  for (const origin of ["store", "import", "system", "legacy", undefined, "admin"]) {
    ctx.origin = origin;
    await cartDetail(req, { json: (value: any) => { body = value; } } as any);
    assert.equal(body.cart.buyer.id, "creator");
    assert.equal(body.cart.creator?.id, origin === "store" ? "creator" : undefined);
    assert.equal(body.cart.activity.find((fact: any) => fact.kind === "created").actor_id, origin === "store" ? "creator" : undefined);
  }
  ctx.origin = "store";
  req.rbac_context.permissions = ["b2b_company:read"];
  queries.length = 0;
  await cartDetail(req, { json: (value: any) => { body = value; } } as any);
  assert.equal(body.cart.creator, null);
  assert.equal(body.cart.buyer, null);
  assert.equal(body.cart.activity.find((fact: any) => fact.kind === "created").actor_id, undefined);
  assert.equal(queries.some(query => query.entity === "customer"), false);
});
test("optional checkout expansion requires native Order read and the same Company attribution", async t => {
  t.mock.method(MedusaModule, "isInstalled", () => true);
  const calls: string[] = [];
  const req = { auth_context: { actor_type: "user", actor_id: "merchant" }, rbac_context: { role_ids: ["role"], permissions: ["b2b_company:read"] }, scope: { resolve: (key: string) => key === "b2b_core" ? { listOrderContexts: async () => [] } : { graph: async ({ entity }: any) => { calls.push(entity); return { data: [{ order_id: "order" }] }; } } } } as any;
  assert.equal(await cartCheckoutFact(req, "cart", "company"), null);
  assert.deepEqual(calls, []);
  req.rbac_context.permissions.push("order:read");
  assert.equal(await cartCheckoutFact(req, "cart", "company"), null);
  assert.deepEqual(calls, ["order_cart"], "a different Company must not reveal Order fields or an actor");
});
test("checkout activity uses the recorded typed placement actor, never the Cart creator", async t => {
  t.mock.method(MedusaModule, "isInstalled", () => true);
  const req = { auth_context: { actor_type: "user", actor_id: "merchant" }, rbac_context: { role_ids: ["role"], permissions: ["order:read", "user:read"] }, scope: { resolve: (key: string) => {
    if (key === "b2b_core") return { listOrderContexts: async () => [{ company_id: "company", placed_by_actor_type: "user", placed_by_actor_id: "native_opaque_id" }] };
    if (key === "user") return { retrieveUser: async (id: string, config: any) => { assert.equal(id, "native_opaque_id"); assert.deepEqual(config.select, ["id", "first_name", "last_name"]); return { first_name: "Placing", last_name: "Merchant", email: "hidden@example.test" }; } };
    return { graph: async ({ entity }: any) => ({ data: entity === "order_cart" ? [{ order_id: "order" }] : [{ id: "order", display_id: 7, created_at: "2026-12-11T12:00:00Z" }] }) };
  } } } as any;
  const result = await cartCheckoutFact(req, "cart", "company");
  assert.deepEqual(result?.actor, { type: "user", name: "Placing Merchant" });
  assert.ok(!JSON.stringify(result).includes("hidden@example.test"));
  req.rbac_context.permissions = ["order:read"];
  assert.deepEqual((await cartCheckoutFact(req, "cart", "company"))?.actor, { type: "user", name: null }, "Order read does not grant User profile read");
});

test("Cart detail applies the same selected Company portfolio as its collection",async()=>{
  let received:any;
  const req:any={params:{id:"cart"},scope:{hasRegistration:(key:string)=>["manta_sales_request_scope","sales_representative"].includes(key),resolve:(key:string)=>{
    if(key==="manta_sales_request_scope")return{user_ids:[]};
    if(key==="sales_representative")return{portfolioQuery:{}};
    return{listCartContexts:async(filters:any)=>{received=filters;return[];}};
  }}};
  await assert.rejects(cartDetail(req,{json(){}} as any),error=>(error as any).type==="not_found");
  assert.equal(received.$and[0].cart_id,"cart");
  assert.ok(Object.keys(received.$and[1]).some(key=>key.includes("false")));
});
