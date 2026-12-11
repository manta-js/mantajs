import { test } from "node:test";
import assert from "node:assert/strict";
import { MedusaError } from "@medusajs/framework/utils";
import { createBankTransferAccess } from "../src/extensions/index.ts";

type World = {
  cartContexts?: any[]; orderContexts?: any[]; resource?: any;
  company?: any; buyers?: any[]; customer?: any;
};
const container = (w: World) => ({
  resolve(key: string) {
    if (key === "b2b_core") return {
      listCartContexts: async () => w.cartContexts ?? [],
      listOrderContexts: async () => w.orderContexts ?? [],
      retrieveCompany: async (id: string) => {
        if (w.company?.id !== id) throw new Error("not found");
        return w.company;
      },
      listBuyers: async () => w.buyers ?? [],
    };
    if (key === "query") return { graph: async () => ({ data: w.resource ? [w.resource] : [] }) };
    if (key === "customer") return { retrieveCustomer: async (id: string) => (w.customer ?? { id }) };
    throw new Error(`unexpected ${key}`);
  },
}) as any;
const check = (w: World, input: Record<string, unknown>) =>
  createBankTransferAccess(container(w)).assertResourceAccess(input as any);
const company = { id: "A", status: "active" };
const buyer = { company_id: "A", customer_id: "alice", active: true };

test("customer authentication is required", async () => {
  await assert.rejects(() => check({}, { resource_type: "cart", resource_id: "c" }), (e: any) => e.type === MedusaError.Types.UNAUTHORIZED);
});

test("a Company cart needs an active Buyer of the attributed Company", async () => {
  const w = { cartContexts: [{ company_id: "A" }], resource: { id: "c", customer_id: "alice" }, company, buyers: [buyer] };
  await check(w, { customer_id: "alice", resource_type: "cart", resource_id: "c" });
  await check(w, { customer_id: "alice", resource_type: "cart", resource_id: "c", company_id: "A" });
  await assert.rejects(() => check(w, { customer_id: "alice", resource_type: "cart", resource_id: "c", company_id: "B" }), (e: any) => e.type === MedusaError.Types.FORBIDDEN);
  await assert.rejects(() => check({ ...w, buyers: [] }, { customer_id: "alice", resource_type: "cart", resource_id: "c" }));
  await assert.rejects(() => check({ ...w, buyers: [{ ...buyer, active: false }] }, { customer_id: "alice", resource_type: "cart", resource_id: "c" }));
  await assert.rejects(() => check({ ...w, company: { ...company, status: "suspended" } }, { customer_id: "alice", resource_type: "cart", resource_id: "c" }));
});

test("a Company order is checked through its OrderContext", async () => {
  const w = { orderContexts: [{ company_id: "A" }], resource: { id: "o", customer_id: "bob" }, company, buyers: [buyer] };
  await check(w, { customer_id: "alice", resource_type: "order", resource_id: "o" });
});

test("an unattributed resource belongs to its native owner only", async () => {
  const w = { resource: { id: "o", customer_id: "alice" } };
  await check(w, { customer_id: "alice", resource_type: "order", resource_id: "o" });
  await assert.rejects(() => check(w, { customer_id: "bob", resource_type: "order", resource_id: "o" }));
  await assert.rejects(() => check(w, { customer_id: "alice", resource_type: "order", resource_id: "o", company_id: "A" }));
  await assert.rejects(() => check({ resource: { id: "o", customer_id: null } }, { customer_id: "alice", resource_type: "order", resource_id: "o" }));
});

test("a business cart without attribution is refused", async () => {
  const w = { resource: { id: "c", customer_id: "alice", metadata: { b2b_context: { company_id: "A" } } } };
  await assert.rejects(() => check(w, { customer_id: "alice", resource_type: "cart", resource_id: "c" }), /Business attribution is missing/);
});

test("unknown resources and types are refused", async () => {
  await assert.rejects(() => check({}, { customer_id: "alice", resource_type: "cart", resource_id: "missing" }));
  await assert.rejects(() => check({}, { customer_id: "alice", resource_type: "payment", resource_id: "p" }));
});
