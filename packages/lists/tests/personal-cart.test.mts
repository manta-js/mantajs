import test from "node:test";
import assert from "node:assert/strict";
import { createMedusaContainer, Modules } from "@medusajs/framework/utils";
import { asValue } from "@medusajs/framework/awilix";
import { addPersonalListToCartWorkflow } from "../src/workflows/personal-cart";

// Real Medusa workflow orchestration, with port fixtures for the pre-write denial.
// A connected native cart batch is a separate integration acceptance requirement.
for (const reason of ["owner", "company", "channel", "completed", "metadata", "deleted-customer"]) {
  test(`personal transfer reauthorizes ${reason} after acquiring the native cart lock`, async () => {
    const container = createMedusaContainer();
    const events: string[] = [];
    const cart = { id: "cart_1", customer_id: "cus_1", sales_channel_id: "sc_1", completed_at: null as Date | null, metadata: {} };
    let bound = false;
    container.register({
      logger: asValue({ info() {}, warn() {}, error() {}, debug() {} }),
      [Modules.LOCKING]: asValue({
        async acquire(key: string) {
          assert.equal(key, cart.id);
          events.push("lock");
          if (reason === "owner") cart.customer_id = "cus_2";
          if (reason === "company") bound = true;
          if (reason === "channel") cart.sales_channel_id = "sc_2";
          if (reason === "completed") cart.completed_at = new Date();
          if (reason === "metadata") cart.metadata = { b2b_context: { company_id: "co_1" } };
        },
        async release() { events.push("release"); },
      }),
      [Modules.CUSTOMER]: asValue({ async retrieveCustomer() {
        assert.equal(events[0], "lock");
        if (reason === "deleted-customer") throw new Error("Customer removed");
        return { id: "cus_1" };
      } }),
      query: asValue({ async graph() { events.push("read"); return { data: [cart] }; } }),
      b2b_core: asValue({ async listCartContexts() { return bound ? [{ company_id: "co_1" }] : []; } }),
    });
    await assert.rejects(() => addPersonalListToCartWorkflow(container).run({
      input: { cart_id: cart.id, customer_id: "cus_1", sales_channel_ids: ["sc_1"], items: [{ variant_id: "v_1", quantity: 1 }] },
    }), (error: unknown) => {
      const message = (error as { message?: string }).message ?? "";
      return (reason === "deleted-customer" ? /Customer removed/ : /active personal cart/).test(message);
    });
    assert.equal(events[0], "lock");
    assert.equal(events.at(-1), "release", "native compensation releases the lock on authorization failure");
  });
}
