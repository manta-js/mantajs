import assert from "node:assert/strict";
import test from "node:test";
import { installDraftPaymentGuard } from "../../src/negotiation/lib/draft-payment-guard";
import { installCompanyPaymentGuard } from "@mantajs/core/lib/company-payment-guard";
function fixture() {
 const calls: string[] = []; const p = { id: "offer", draft_order_id: "order_draft" };
 const inventory = { createReservationItems: async (_input?: any) => { calls.push("inventory"); return []; } };
 const orders = { listOrderItems: async () => [{ item_id: "item", order_id: p.draft_order_id }], listOrders: async () => [{ id: p.draft_order_id, is_draft_order: true }], updateOrders: async () => { calls.push("conversion"); } };
 const payment = { createPaymentSession: async () => { calls.push("PSP"); return { id: "session" }; } };
 const modules: Record<string, any> = { b2b_proposition_management: { listPropositions: async () => [p] }, inventory, order: orders, payment, query: { graph: async ({ entity }: any) => ({ data: entity === "order_payment_collection" ? [{ order_id: p.draft_order_id }] : entity === "order" ? [{ id: p.draft_order_id, is_draft_order: true }] : entity === "payment_collection" ? [{ id: "pc", cart: null }] : [] }) } };
 const scope: any = { hasRegistration: (key: string) => key in modules, resolve: (key: string) => { assert(key in modules, key); return modules[key]; } };
 return { calls, modules, scope, inventory, orders, payment };
}
test("Native SDK inventory is refused before reservation for a negotiated Draft", async () => {
 const f = fixture(); installDraftPaymentGuard(f.scope);
 await assert.rejects(() => f.inventory.createReservationItems({ line_item_id: "item" } as never), /placement gateway/); assert.deepEqual(f.calls, []);
});
test("Native SDK flag conversion is refused before Order mutation for both overloads", async () => {
 const f = fixture(); installDraftPaymentGuard(f.scope);
 await assert.rejects(() => (f.orders.updateOrders as any)({ id: "order_draft", is_draft_order: false }), /placement gateway/);
 await assert.rejects(() => (f.orders.updateOrders as any)({ id: "order_draft" }, { is_draft_order: false }), /placement gateway/); assert.deepEqual(f.calls, []);
});
test("Native SDK provider creation requires private gateway context before local session or PSP", async () => {
 const f = fixture(); installDraftPaymentGuard(f.scope);
 await assert.rejects(() => (f.payment.createPaymentSession as any)("pc", { provider_id: "pp_system_default", amount: 100, currency_code: "eur" }), /placement gateway/); assert.deepEqual(f.calls, []);
});
for (const cartFirst of [true, false]) test(`Cart and Draft installation is stable across scoped module copies, Cart first=${cartFirst}`, () => {
 const f = fixture(); if (cartFirst) installCompanyPaymentGuard(f.scope); installDraftPaymentGuard(f.scope);
 const guarded = f.payment.createPaymentSession; installCompanyPaymentGuard(f.scope); installDraftPaymentGuard(f.scope); assert.equal(f.payment.createPaymentSession, guarded);
 f.modules.payment = { ...f.payment }; installDraftPaymentGuard(f.scope); installCompanyPaymentGuard(f.scope); assert.equal(f.modules.payment.createPaymentSession, guarded);
});
test("Inventory unrelated to an Order retains native behavior", async () => {
 const f = fixture(); f.orders.listOrderItems = async () => []; installDraftPaymentGuard(f.scope); await f.inventory.createReservationItems({ line_item_id: "cart_item" } as never); assert.deepEqual(f.calls, ["inventory"]);
});
