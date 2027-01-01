import assert from "node:assert/strict";
import test from "node:test";
import { asValue } from "@medusajs/framework/awilix";
import { createMedusaContainer, Modules } from "@medusajs/framework/utils";
import {
  listCompanyShippingOptionsWorkflow,
  addCompanyShippingMethodWorkflow,
  calculateCompanyShippingOptionWorkflow,
} from "../src/workflows/company-shipping";
import { refreshCompanyCartWorkflow } from "../src/workflows/company-cart-refresh";
import { updateCompanyCartPromotionsWorkflow } from "../src/workflows/company-cart-promotions";

function fixture(
  settings: {
    state?: string;
    revoked?: boolean;
    rejectData?: boolean;
    failRefresh?: boolean;
    failPromotionAfterShipping?: boolean;
    calculatedProfile?: string;
  } = {},
) {
  const container = createMedusaContainer();
  const queries: any[] = [],
    providers: any[] = [],
    effects: string[] = [],
    attached: any[] = [];
  let locked = false;
  const removedMethods = new Map<string, any>();
  const activities = new Map<string, any>();
  const promotionContexts: any[] = [];
  const cart: any = {
    id: "cart",
    raw_total: 0,
    total: 0,
    promotions: [],
    currency_code: "eur",
    region_id: "reg",
    sales_channel_id: "sc",
    customer_id: "customer",
    customer: { id: "customer", groups: [{ id: "personal" }] },
    region: { id: "reg" },
    shipping_address: {
      country_code: "fr",
      province: "idf",
      city: "Paris",
      postal_code: "75001",
    },
    shipping_methods: [
      { id: "old", shipping_option: { shipping_profile_id: "profile" } },
      { id: "keep", shipping_option: { shipping_profile_id: "other" } },
      { id: "legacy" },
    ],
    items: [
      {
        id: "item",
        requires_shipping: true,
        quantity: 2,
        variant_id: "variant",
        unit_price: 50,
        is_custom_price: false,
        variant: { product: { shipping_profile: { id: "profile" } } },
      },
      {
        id: "other",
        quantity: 1,
        unit_price: 6,
        requires_shipping: true,
        variant: { product: { shipping_profile: { id: "other" } } },
      },
    ],
  };
  const option = (id: string, price_type: string) => ({
    id,
    name: id,
    price_type,
    provider_id: "provider",
    shipping_profile_id:
      price_type === "calculated"
        ? (settings.calculatedProfile ?? "profile")
        : "profile",
    service_zone: { fulfillment_set_id: "fs" },
    data: { contract: "company" },
  });
  container.register({
    logger: asValue({ info() {}, warn() {}, error() {}, debug() {} }),
    b2b_core: asValue({
      listCheckoutAttempts: async () => [],
      listCartActivities: async ({ id }: { id: string }) => activities.has(id) ? [activities.get(id)] : [],
      createCartActivities: async (row: any) => { activities.set(row.id, row); return row; },
      deleteCartActivities: async (id: string) => { activities.delete(id); },
      retrieveCompany: async () => ({
        id: "company",
        status: "active",
        currency_code: "eur",
      }),
      getPurchaseState: async () => {
        assert.equal(locked, true);
        effects.push("guard");
        return { state: settings.state ?? "open" };
      },
      listBuyers: async () =>
        settings.revoked && locked
          ? []
          : [{ company_id: "company", customer_id: "customer", active: true, role: "member" }],
      listCartContexts: async () => [{ company_id: "company" }],
      getCompanyGroupIds: async () => ["company-group"],
    }),
    [Modules.CUSTOMER]: asValue({
      retrieveCustomer: async () => ({ id: "customer" }),
    }),
    query: asValue({
      graph: async (q: any) => {
        queries.push(q);
        if (q.entity === "cart") {
          if (settings.failRefresh && q.fields.includes("items.tax_lines.*"))
            throw new Error("refresh failed");
          return { data: [cart] };
        }
        if (q.entity === "sales_channels")
          return {
            data: [
              {
                stock_locations: [
                  {
                    id: "loc",
                    address: { country_code: "fr" },
                    fulfillment_sets: [{ id: "fs" }],
                  },
                ],
              },
            ],
          };
        if (q.entity === "variant")
          return { data: [{ id: "variant", price_set: { id: "ps" } }] };
        if (q.entity === "variants")
          return {
            data: [{ id: "variant", product: { status: "published" } }],
          };
        if (q.entity === "promotion") return { data: [] };
        if (q.entity === "shipping_options")
          return {
            data: [
              option("flat", "flat"),
              option("calculated", "calculated"),
            ].filter((o) => !q.filters.id || q.filters.id.includes(o.id)),
          };
        throw new Error(q.entity);
      },
    }),
    remoteQuery: asValue(async (q: any) => {
      queries.push(q);
      if (q.entryPoint === "cart_promotion") return [];
      const context = q.variables.calculated_price.context;
      assert.deepEqual(context.customer.groups, []);
      assert.equal(context.company_id, "company");
      return [
        {
          ...option("flat", "flat"),
          calculated_price: {
            calculated_amount: 7,
            is_calculated_price_tax_inclusive: true,
          },
        },
      ].filter((o) => q.variables.id.includes(o.id));
    }),
    [Modules.LOCKING]: asValue({
      acquire: async (key: string) => {
        assert.equal(key, "cart");
        locked = true;
        effects.push("lock");
      },
      release: async () => {
        locked = false;
        effects.push("unlock");
        return true;
      },
    }),
    [Modules.CART]: asValue({
      listShippingMethods: async (filter: any) =>
        structuredClone(
          cart.shipping_methods.filter((m: any) => filter.id.includes(m.id)),
        ),
      updateShippingMethods: async (updates: any[]) => {
        assert.equal(locked, true);
        effects.push("reprice");
        for (const update of updates)
          Object.assign(
            cart.shipping_methods.find((m: any) => m.id === update.id),
            update,
          );
        return updates;
      },
      listLineItems: async (filter: any) =>
        structuredClone(
          cart.items.filter((i: any) => filter.id.includes(i.id)),
        ),
      updateLineItems: async (updates: any[]) => {
        for (const update of updates)
          Object.assign(
            cart.items.find((i: any) => i.id === update.selector.id),
            update.data,
          );
        return cart.items;
      },
      listShippingMethodTaxLines: async () => [],
      listLineItemTaxLines: async () => [],
      setLineItemTaxLines: async () => [],
      setShippingMethodTaxLines: async () => [],
      upsertLineItemTaxLines: async () => [],
      upsertShippingMethodTaxLines: async () => [],
      softDeleteShippingMethods: async (ids: string[]) => {
        assert.equal(locked, true);
        effects.push(`remove:${ids.join()}`);
        for (const method of cart.shipping_methods.filter((m: any) =>
          ids.includes(m.id),
        ))
          removedMethods.set(method.id, method);
        cart.shipping_methods = cart.shipping_methods.filter(
          (m: any) => !ids.includes(m.id),
        );
        return [];
      },
      restoreShippingMethods: async (ids: string[]) => {
        effects.push(`restore:${ids.join()}`);
        cart.shipping_methods.push(...ids.map((id) => removedMethods.get(id)));
      },
      addShippingMethods: async (methods: any[]) => {
        assert.equal(locked, true);
        effects.push("add");
        attached.push(...methods);
        const created = methods.map((m, i) => ({
          ...m,
          id: `new${i}`,
          adjustments: [],
          tax_lines: [],
        }));
        cart.shipping_methods.push(...created);
        return created;
      },
      deleteShippingMethods: async (ids: string[]) => {
        effects.push(`delete:${ids.join()}`);
        cart.shipping_methods = cart.shipping_methods.filter(
          (m: any) => !ids.includes(m.id),
        );
      },
    }),
    link: asValue({ create: async () => {}, dismiss: async () => {} }),
    [Modules.PROMOTION]: asValue({
      computeActions: async (_codes: string[], context: any) => {
        assert.deepEqual(context.customer.groups, []);
        promotionContexts.push(structuredClone(context));
        if (settings.failPromotionAfterShipping && promotionContexts.length > 1)
          throw new Error("promotion failed after shipping");
        return [];
      },
    }),
    [Modules.TAX]: asValue({}),
    [Modules.PRICING]: asValue({
      calculatePrices: async (_filters: any, config: any) => {
        assert.deepEqual(config.context.customer.groups, []);
        assert.equal(config.context.company_id, "company");
        return [
          {
            id: "ps",
            calculated_amount: 12,
            original_amount: 20,
            is_calculated_price_tax_inclusive: true,
            calculated_price: { price_list_type: "sale" },
          },
        ];
      },
    }),
    [Modules.EVENT_BUS]: asValue({
      emit: async () => {},
      releaseGroupedEvents: async () => {},
      clearGroupedEvents: async () => {},
    }),
    [Modules.FULFILLMENT]: asValue({
      validateFulfillmentData: async (
        _provider: any,
        _option: any,
        data: any,
        context: any,
      ) => {
        assert.deepEqual(context.customer.groups, []);
        assert.equal(locked, true);
        effects.push("validate");
        if (settings.rejectData) throw new Error("invalid provider data");
        return { ...data, validated: true };
      },
      calculateShippingOptionsPrices: async (input: any[]) => {
        providers.push(...input);
        return input.map(() => ({
          calculated_amount: 9,
          is_calculated_price_tax_inclusive: false,
        }));
      },
    }),
  });
  return {
    container,
    cart,
    queries,
    providers,
    effects,
    attached,
    promotionContexts,
  };
}
const input = {
  company_id: "company",
  customer_id: "customer",
  cart_id: "cart",
};
test("Company shipping prices exclude personal groups in flat and calculated pricing, preserve geography, profile and provider data", async () => {
  const { container, cart, queries, providers } = fixture();
  const { result } = await listCompanyShippingOptionsWorkflow(container).run({
    input: {
      ...input,
      options: [{ id: "calculated", data: { pickup: "desk" } }, { id: "flat" }],
    },
  });
  assert.deepEqual(
    result.map((o: any) => [o.id, o.amount, o.is_tax_inclusive]),
    [
      ["flat", 7, true],
      ["calculated", 9, false],
    ],
  );
  assert.deepEqual(providers[0].context.customer.groups, []);
  assert.equal(providers[0].context.company_id, "company");
  assert.deepEqual(
    providers[0].context.items.map((i: any) => i.id),
    ["item"],
  );
  assert.equal(providers[0].context.from_location.id, "loc");
  assert.deepEqual(providers[0].data, { pickup: "desk" });
  assert.deepEqual(cart.customer.groups, [{ id: "personal" }]);
  const selection = queries.find((q) => q.entity === "shipping_options");
  assert.deepEqual(selection.filters.fulfillment_set_id, ["fs"]);
  assert.deepEqual(selection.filters.address, {
    country_code: "fr",
    province_code: "idf",
    city: "Paris",
    postal_expression: "75001",
  });
});
test("targeted calculation rejects an option unavailable to the cart", async () => {
  const { container } = fixture();
  await assert.rejects(
    () =>
      listCompanyShippingOptionsWorkflow(container).run({
        input: { ...input, options: [{ id: "foreign" }] },
      }),
    (error: any) => /not available/.test(error.message),
  );
});

test("targeted calculation carries data and returns the native calculated-price shape", async () => {
  const { container, providers } = fixture();
  const { result } = await calculateCompanyShippingOptionWorkflow(
    container,
  ).run({
    input: { ...input, option_id: "calculated", data: { pickup: "desk" } },
  });
  assert.equal(result.amount, 9);
  assert.ok(result.calculated_price);
  assert.equal(result.calculated_price.calculated_amount, 9);
  assert.deepEqual(providers[0].data, { pickup: "desk" });
});
for (const state of ["held", "transferred"])
  test(`attachment rechecks ${state} under the cart lock`, async () => {
    const { container, effects } = fixture({ state });
    const { errors } = await addCompanyShippingMethodWorkflow(container).run({
      input: { ...input, options: [{ id: "flat" }] },
      throwOnError: false,
    });
    assert.equal(errors.length, 1);
    assert.deepEqual(effects, ["lock", "guard", "unlock"]);
  });
test("attachment rechecks revoked Buyer under the lock", async () => {
  const { container, effects } = fixture({ revoked: true });
  const { errors } = await addCompanyShippingMethodWorkflow(container).run({
    input: { ...input, options: [{ id: "flat" }] },
    throwOnError: false,
  });
  assert.equal(errors.length, 1);
  assert.deepEqual(effects, ["lock", "unlock"]);
});
test("invalid provider data prevents removal or attachment", async () => {
  const { container, effects } = fixture({ rejectData: true });
  const { errors } = await addCompanyShippingMethodWorkflow(container).run({
    input: { ...input, options: [{ id: "flat", data: { pickup: "desk" } }] },
    throwOnError: false,
  });
  assert.match(errors[0].error.message, /invalid provider data/);
  assert.deepEqual(effects, ["lock", "guard", "validate", "unlock"]);
});
test("refresh failure compensates replacement methods and restores colliding profiles before releasing lock", async () => {
  const { container, effects, attached } = fixture({ failRefresh: true });
  const { errors } = await addCompanyShippingMethodWorkflow(container).run({
    input: { ...input, options: [{ id: "flat", data: { pickup: "desk" } }] },
    throwOnError: false,
  });
  assert.match(errors[0].error.message, /refresh failed/);
  assert.deepEqual(effects, [
    "lock",
    "guard",
    "validate",
    "remove:old,legacy",
    "add",
    "guard",
    "delete:new0",
    "restore:old,legacy",
    "unlock",
  ]);
  assert.deepEqual(attached[0], {
    cart_id: "cart",
    shipping_option_id: "flat",
    amount: 7,
    name: "flat",
    is_tax_inclusive: true,
    data: { pickup: "desk", validated: true },
  });
});

test("incoming methods with the same shipping profile are refused before changing the cart", async () => {
  const { container, effects } = fixture();
  const { errors } = await addCompanyShippingMethodWorkflow(container).run({
    input: { ...input, options: [{ id: "flat" }, { id: "calculated" }] },
    throwOnError: false,
  });
  assert.match(errors[0].error.message, /distinct shipping profiles/);
  assert.deepEqual(effects, ["lock", "guard", "unlock"]);
});
test("completed cart cannot attach a shipping method", async () => {
  const { container, cart, effects } = fixture();
  cart.completed_at = new Date();
  const { errors } = await addCompanyShippingMethodWorkflow(container).run({
    input: { ...input, options: [{ id: "flat" }] },
    throwOnError: false,
  });
  assert.match(errors[0].error.message, /Completed carts/);
  assert.deepEqual(effects, ["lock", "guard", "unlock"]);
});

test("attached flat price stays Company-priced through the entire promotion and payment refresh", async () => {
  const { container, cart, promotionContexts } = fixture();
  cart.shipping_methods = [];
  await addCompanyShippingMethodWorkflow(container).run({
    input: { ...input, options: [{ id: "flat" }] },
  });
  assert.equal(cart.shipping_methods[0].amount, 7);
  assert.ok(promotionContexts.length > 0);
  assert.deepEqual(cart.customer.groups, [{ id: "personal" }]);
});
test("attached provider price keeps sanitized context on the recursive shipping refresh and defaults absent data to an object", async () => {
  const { container, cart, providers } = fixture();
  cart.shipping_methods = [];
  await addCompanyShippingMethodWorkflow(container).run({
    input: { ...input, options: [{ id: "calculated" }] },
  });
  assert.equal(cart.shipping_methods[0].amount, 9);
  assert.ok(providers.length >= 2);
  for (const request of providers) {
    assert.deepEqual(request.context.customer.groups, []);
    assert.ok(request.data && typeof request.data === "object");
  }
});
test("Company promotion repricing removes unavailable and orphan-profile shipping methods", async () => {
  const { container, cart } = fixture({ calculatedProfile: "other" });
  cart.items = cart.items.filter((i: any) => i.id === "item");
  cart.shipping_methods = [
    {
      id: "keep",
      shipping_option_id: "flat",
      amount: 20,
      is_tax_inclusive: false,
    },
    { id: "invalid", shipping_option_id: "gone", amount: 2 },
    { id: "orphan", shipping_option_id: "calculated", amount: 9 },
  ];
  await updateCompanyCartPromotionsWorkflow(container).run({ input });
  assert.deepEqual(
    cart.shipping_methods.map((m: any) => [m.id, m.amount]),
    [["keep", 7]],
  );
});
test("shipping repricing and removals compensate when promotion recomputation fails", async () => {
  const { container, cart } = fixture({ failPromotionAfterShipping: true });
  cart.shipping_methods = [
    {
      id: "keep",
      shipping_option_id: "flat",
      amount: 20,
      is_tax_inclusive: false,
    },
    { id: "invalid", shipping_option_id: "gone", amount: 2 },
  ];
  const { errors } = await updateCompanyCartPromotionsWorkflow(container).run({
    input,
    throwOnError: false,
  });
  assert.match(errors[0].error.message, /promotion failed after shipping/);
  assert.deepEqual(
    cart.shipping_methods.map((m: any) => [m.id, m.amount]).sort(),
    [
      ["invalid", 2],
      ["keep", 20],
    ],
  );
});
test("trusted backend force refresh reprices native lines with Company context and preserves custom prices", async () => {
  const { container, cart } = fixture();
  cart.shipping_methods = [];
  cart.items.push({
    id: "explicit",
    variant_id: "variant",
    quantity: 1,
    unit_price: 40,
    is_custom_price: false,
    compare_at_unit_price: 55,
  });
  cart.items.push({
    id: "custom",
    variant_id: "variant",
    quantity: 1,
    unit_price: 3,
    is_custom_price: true,
    is_tax_inclusive: false,
  });
  await refreshCompanyCartWorkflow(container).run({
    input: { cart_id: "cart", force_refresh: true },
  });
  assert.equal(cart.items.find((i: any) => i.id === "item").unit_price, 12);
  assert.equal(
    cart.items.find((i: any) => i.id === "item").compare_at_unit_price,
    20,
  );
  assert.equal(cart.items.find((i: any) => i.id === "custom").unit_price, 3);
});

test("single shipping method keeps native orphan-profile exception", async () => {
  const { container, cart } = fixture({ calculatedProfile: "other" });
  cart.items = cart.items.filter((i: any) => i.id === "item");
  cart.shipping_methods = [
    {
      id: "single",
      shipping_option_id: "calculated",
      amount: 9,
      is_tax_inclusive: false,
    },
  ];
  await updateCompanyCartPromotionsWorkflow(container).run({ input });
  assert.equal(cart.shipping_methods[0].id, "single");
});
test("refresh removes all unavailable shipping methods while public targeted calls still reject them", async () => {
  const { container, cart } = fixture();
  cart.shipping_methods = [
    { id: "invalid", shipping_option_id: "gone", amount: 9 },
  ];
  await refreshCompanyCartWorkflow(container).run({ input });
  assert.deepEqual(cart.shipping_methods, []);
  await assert.rejects(
    () =>
      calculateCompanyShippingOptionWorkflow(container).run({
        input: { ...input, option_id: "gone" },
      }),
    (error: any) => /not available/.test(error.message),
  );
});

test("refresh removes a legacy method with no option without pricing unrelated providers", async () => {
  const { container, cart, providers } = fixture();
  cart.shipping_methods = [{ id: "legacy", amount: 9 }];
  await refreshCompanyCartWorkflow(container).run({ input });
  assert.deepEqual(cart.shipping_methods, []);
  assert.deepEqual(providers, []);
});
