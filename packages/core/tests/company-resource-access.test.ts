import { test } from "node:test";
import assert from "node:assert/strict";
import { pricingContext, requireCart } from "../src/lib/context";
function scope() {
  const company = { id: "A", status: "active", currency_code: "eur" };
  const cart = {
    id: "cartA",
    currency_code: "eur",
    customer_id: "alice",
    customer: {
      id: "alice",
      email: "alice@example.test",
      groups: [{ id: "vip" }],
    },
    metadata: { b2b_context: { company_id: "A" } },
  };
  const svc = {
    retrieveCompany: async () => company,
    listBuyers: async ({ customer_id }: any) =>
      customer_id === "bob"
        ? [{ company_id: "A", customer_id: "bob", active: true, role: "member" }]
        : [],
    listCartContexts: async () => [
      { company_id: "A", cart_id: "cartA", customer_id: "alice" },
    ],
    getCompanyGroupIds: async () => ["reseller"],
  };
  return {
    resolve: (name: string) =>
      name === "b2b_core"
        ? svc
        : name === "customer"
          ? { retrieveCustomer: async (id: string) => ({ id }) }
          : { graph: async () => ({ data: [cart] }) },
  } as any;
}
test("an active company member can use a shared cart after its creator was revoked", async () => {
  const container = scope();
  const cart = await requireCart(container, "A", "cartA", "bob");
  assert.equal(cart.customer_id, "alice");
  const context = await pricingContext(container, "cartA");
  assert.deepEqual(context, {
    commerce_type: "b2b",
    sales_channel_id: undefined,
    company_id: "A",
    company_group_ids: ["reseller"],
    company_audience: ["company:A", "group:reseller"],
    customer: { id: "alice", email: "alice@example.test", groups: [] },
  });
});
test("the revoked creator cannot use the shared cart even though provenance still names them", async () => {
  await assert.rejects(
    requireCart(scope(), "A", "cartA", "alice"),
    /Company access/,
  );
});
