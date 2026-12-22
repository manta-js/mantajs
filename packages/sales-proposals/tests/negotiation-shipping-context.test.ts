import assert from "node:assert/strict";
import { test } from "node:test";
import { ComputedActions } from "@medusajs/framework/utils";
import { B2BExtensionRegistry } from "@mantajs/core/extensions/index";
import { refreshShippingPromotions } from "../src/negotiation/lib/shipping-promotions.ts";

function fixture(
  qualifies: (context: any) => boolean,
  registry?: B2BExtensionRegistry,
) {
  const contexts: any[] = [];
  let saved: any[] = [];
  const order = {
    id: "order_a",
    version: 1,
    currency_code: "eur",
    subtotal: 100,
    total: 110,
    metadata: { b2b_context: { company_id: "company_a" } },
    customer: { id: "buyer_a", groups: [{ id: "personal_vip" }] },
    items: [],
    promotions: [{ id: "promo_shipping", code: "COMPANY_SHIPPING" }],
    shipping_methods: [
      {
        id: "ship_a",
        amount: 10,
        adjustments: [
          {
            id: "native_adjustment",
            version: 1,
            code: "COMPANY_SHIPPING",
            amount: 10,
            promotion_id: "promo_shipping",
          },
          { id: "manual_adjustment", amount: 1 },
        ],
      },
    ],
  };
  const services: Record<string, any> = {
    query: {
      graph: async ({ entity }: any) => ({
        data: entity === "promotion" ? order.promotions : [order],
      }),
    },
    b2b_core: {
      ...(registry ? { extensions: registry } : {}),
      listOrderContexts: async () => [
        { company_id: "company_a", customer_id: "buyer_a" },
      ],
      retrieveCompany: async () => ({
        id: "company_a",
        status: "active",
        currency_code: "eur",
      }),
      getCompanyGroupIds: async () => ["company_resellers"],
    },
    promotion: {
      computeActions: async (_codes: string[], context: any) => {
        contexts.push(context);
        return qualifies(context)
          ? [
              {
                action: ComputedActions.ADD_SHIPPING_METHOD_ADJUSTMENT,
                shipping_method_id: "ship_a",
                code: "COMPANY_SHIPPING",
                amount: 10,
              },
            ]
          : [];
      },
    },
    order: {
      setOrderShippingMethodAdjustments: async (
        _id: string,
        adjustments: any[],
      ) => {
        saved = adjustments;
      },
    },
  };
  return {
    scope: { resolve: (key: string) => services[key] } as any,
    contexts,
    saved: () => saved,
  };
}

test("refreshing shipping preserves a native Company promotion with its authoritative B2B audience", async () => {
  const f = fixture(
    (c) =>
      c.commerce_type === "b2b" &&
      c.company_id === "company_a" &&
      c.company_group_ids?.includes("company_resellers"),
  );
  await refreshShippingPromotions(f.scope, "order_a");
  const discount = f.saved().find((a) => a.code === "COMPANY_SHIPPING");
  assert.equal(
    discount?.amount,
    10,
    "Refreshing must not erase the native B2B shipping discount",
  );
  assert.equal(discount?.id, "native_adjustment");
  assert.equal(f.saved().find((a) => a.id === "manual_adjustment")?.amount, 1);
});

test("personal customer groups cannot qualify a Company shipping promotion", async () => {
  const f = fixture((c) =>
    c.customer?.groups?.some((g: any) => g.id === "personal_vip"),
  );
  await refreshShippingPromotions(f.scope, "order_a");
  assert.equal(
    f.saved().some((a) => a.code === "COMPANY_SHIPPING"),
    false,
  );
  assert.deepEqual(f.contexts[0].customer.groups, []);
});

test("shipping refresh uses the registered commercial extension context once", async () => {
  let calls = 0;
  const registry = new B2BExtensionRegistry().register({
    id: "shipping-tier",
    commercial_keys: ["account_tier"],
    commercialContext(input) {
      calls++;
      assert.equal(input.target, "promotion");
      assert.equal(input.company_id, "company_a");
      return { account_tier: "gold" };
    },
  });
  const f = fixture((c) => c.account_tier === "gold", registry);
  await refreshShippingPromotions(f.scope, "order_a");
  assert.equal(
    f.saved().find((a) => a.code === "COMPANY_SHIPPING")?.amount,
    10,
  );
  assert.equal(calls, 1);
});
