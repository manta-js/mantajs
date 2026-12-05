import test from "node:test";
import assert from "node:assert/strict";
import Provider from "../src/providers/weight-shipping/service";
import { liveItems } from "../src/lib/items";
import { totalWeight } from "../src/lib/rules";
test("native Admin fulfillment options carry the published rate-card binding without a seed", async () => {
  const cards = [
    { id: "draft", name: "Draft", active_version_id: null },
    { id: "live", name: "France standard", active_version_id: "v_live" },
    { id: "invalid", name: "Unpublished", active_version_id: "v_draft" },
  ];
  const provider = new Provider({
    weight_shipping: {
      listAndCountWeightRateCards: async (filter: any, config: any) => {
        assert.equal(filter.archived, false);
        return [
          cards.slice(config.skip, config.skip + config.take),
          cards.length,
        ];
      },
      retrieveWeightRateVersion: async (id: string) => ({
        id,
        rate_card_id: id === "v_live" ? "live" : "invalid",
        published_at: id === "v_live" ? "2026-10-28" : null,
      }),
    },
  });
  assert.deepEqual(await provider.getFulfillmentOptions(), [
    { id: "live", name: "France standard", rate_card_id: "live" },
  ]);
});
test("provider refetches physical weights and ignores browser weight, currency and version overrides", async () => {
  let received: any[] = [];
  const query = {
    graph: async (input: any) => {
      assert.deepEqual(input.filters.id, ["v1"]);
      return { data: [{ id: "v1", weight: 1500, product: { weight: 1 } }] };
    },
  };
  const provider = new Provider({
    query,
    weight_shipping: {
      calculate: async (...args: any[]) => {
        received = args;
        return { amount: 8.5, is_tax_inclusive: true };
      },
    },
  });
  const result = await provider.calculatePrice(
    { rate_card_id: "card", version_id: "published" },
    { weight: 1, currency_code: "usd", version_id: "forged" },
    {
      items: [
        {
          variant_id: "v1",
          quantity: 2,
          requires_shipping: true,
          variant: { weight: 1 },
        },
      ],
      currency_code: "eur",
      shipping_address: { country_code: "fr" },
    } as any,
  );
  assert.deepEqual(received, ["card", "published", "fr", "eur", 3000]);
  assert.deepEqual(result, {
    calculated_amount: 8.5,
    is_calculated_price_tax_inclusive: true,
  });
  assert.deepEqual(
    await provider.validateFulfillmentData({}, { weight: 0 }, {}),
    {},
  );
});
test("projected quantities are used instead of persisted cart quantities", async () => {
  const items = await liveItems(
    { graph: async () => ({ data: [{ id: "v", weight: 1501 }] }) },
    [{ variant_id: "v", quantity: 2 }],
  );
  assert.equal(totalWeight(items), 3002);
});
test("live missing weights fail, unshippable trusted native items are excluded", async () => {
  const query = {
    graph: async () => ({
      data: [{ id: "v", weight: null, product: { weight: null } }],
    }),
  };
  await assert.rejects(async () =>
    totalWeight(await liveItems(query, [{ variant_id: "v", quantity: 1 }])),
  );
  assert.equal(
    totalWeight(
      await liveItems(query, [{ quantity: 1, requires_shipping: false }]),
    ),
    0,
  );
  await assert.rejects(() => liveItems(query, [{ quantity: 1 }]));
});
test("draft native context without currency resolves the native order currency, never browser data", async () => {
  let currency: any;
  const provider = new Provider({
    query: {
      graph: async ({ entity }: any) => ({
        data:
          entity === "order"
            ? [{ id: "order_native", currency_code: "eur" }]
            : [{ id: "v", weight: 1000 }],
      }),
    },
    weight_shipping: {
      calculate: async (_id: any, _v: any, _c: any, cur: any) => {
        currency = cur;
        if (!cur) throw new Error("currency missing");
        return { amount: 12, is_tax_inclusive: false };
      },
    },
  });
  await provider.calculatePrice(
    { rate_card_id: "card" },
    { currency_code: "usd" },
    {
      id: "order_native",
      items: [{ variant_id: "v", quantity: 3 }],
      shipping_address: { country_code: "fr" },
    } as any,
  );
  assert.equal(currency, "eur");
});
