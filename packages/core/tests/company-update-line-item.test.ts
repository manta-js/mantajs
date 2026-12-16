import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createMedusaContainer, Modules } from "@medusajs/framework/utils";
import { asValue } from "@medusajs/framework/awilix";
import { updateCompanyCartLineItemWorkflow as workflow } from "../src/workflows/company-update-line-item";
import { B2BExtensionRegistry } from "../src/extensions";

function fixture(
  options: {
    state?: string;
    revoked?: boolean;
    missingPrice?: boolean;
    custom?: boolean;
    inventory?: boolean;
    refreshFailure?: boolean;
    completed?: boolean;
    wrongLine?: boolean;
  } = {},
) {
  const sequence: string[] = [],
    contexts: any[] = [],
    updates: any[] = [];
  const customer = { id: "customer", groups: [{ id: "personal-vip" }] };
  const item = {
    id: "line",
    variant_id: "variant",
    title: "Widget",
    quantity: 1,
    unit_price: 90,
    is_custom_price: !!options.custom,
    is_tax_inclusive: false,
  };
  const cart = {
    id: "cart",
    currency_code: "eur",
    customer_id: customer.id,
    customer,
    region_id: "region",
    region: { id: "region" },
    sales_channel_id: "channel",
    items: options.wrongLine ? [] : [item],
    completed_at: options.completed ? new Date() : null,
    metadata: {},
  };
  const variant = {
    id: "variant",
    manage_inventory: !!options.inventory,
    allow_backorder: false,
    inventory_items: [],
    calculated_price: options.missingPrice
      ? null
      : {
          calculated_amount: 42,
          original_amount: 60,
          is_calculated_price_tax_inclusive: true,
          calculated_price: { price_list_type: "sale" },
        },
  };
  const registry = new B2BExtensionRegistry().register({
    id: "tier",
    commercial_keys: ["account_tier"],
    commercialContext: () => ({ account_tier: "gold" }),
  });
  const container = createMedusaContainer();
  container.register({
    logger: asValue({ debug() {}, error() {}, info() {}, warn() {} }),
    [Modules.LOCKING]: asValue({
      acquire: async () => {
        sequence.push("lock");
      },
      release: async () => {
        sequence.push("release");
      },
    }),
    [Modules.CUSTOMER]: asValue({ retrieveCustomer: async () => customer }),
    b2b_core: asValue({
      listCheckoutAttempts: async () => [],
      extensions: registry,
      retrieveCompany: async () => ({
        id: "company",
        status: "active",
        currency_code: "eur",
      }),
      listBuyers: async () => {
        sequence.push("buyer");
        return options.revoked
          ? []
          : [{ company_id: "company", customer_id: "customer", active: true, role: "member" }];
      },
      listCartContexts: async () => [
        { company_id: "company", cart_id: "cart" },
      ],
      getCompanyGroupIds: async () => ["reseller"],
      getPurchaseState: async () => {
        sequence.push("guard");
        return { state: options.state ?? "open" };
      },
    }),
    query: asValue({
      graph: async (config: any) => {
        if (config.entity === "variants") {
          sequence.push("prices");
          contexts.push(config.context.calculated_price);
          return { data: [variant] };
        }
        if (options.refreshFailure && updates.length) {
          sequence.push("refresh");
          throw new Error("refresh failed");
        }
        return { data: [cart] };
      },
    }),
    [Modules.CART]: asValue({
      listLineItems: async () => [item],
      softDeleteLineItems: async (ids: string[]) => {
        assert.deepEqual(ids, ["line"]);
        sequence.push("delete");
        throw new Error("delete boundary reached");
      },
      updateLineItems: async (_selector: any, data: any) => {
        sequence.push("write");
        updates.push(data);
        if (!options.refreshFailure) throw new Error("write boundary reached");
        return [data];
      },
    }),
  });
  return { container, sequence, contexts, updates, customer, item };
}
const input = {
  company_id: "company",
  customer_id: "customer",
  cart_id: "cart",
  item_id: "line",
  update: { quantity: 3 },
};
const run = (f: ReturnType<typeof fixture>) =>
  workflow(f.container).run({ input, throwOnError: false });
const pricing = (f: ReturnType<typeof fixture>) => {
  // QueryContext stores the public query payload under its symbol key.
  const c = f.contexts[0];
  return Object.getOwnPropertySymbols(c).length
    ? c[Object.getOwnPropertySymbols(c)[0]]
    : c;
};

test("Company quantity uses Company audiences and a Customer copy without personal groups", async () => {
  const f = fixture();
  const { errors } = await run(f);
  assert.match(errors[0].error.message, /write boundary reached/);
  const c = pricing(f);
  assert.deepEqual(c.customer.groups, []);
  assert.deepEqual(f.customer.groups, [{ id: "personal-vip" }]);
  assert.equal(c.company_id, "company");
  assert.deepEqual(c.company_group_ids, ["reseller"]);
  assert.equal(c.commerce_type, "b2b");
  assert.equal(c.account_tier, "gold");
  assert.equal(c.quantity, 3);
  assert.equal(c.sales_channel_id, "channel");
  assert.equal(c.currency_code, "eur");
  assert.equal(f.updates[0].unit_price, 42);
  assert.equal(f.updates[0].compare_at_unit_price, 60);
  assert.equal(f.updates[0].is_custom_price, false);
  assert.equal(f.updates[0].is_tax_inclusive, true);
});

for (const state of ["held", "transferred"])
  test(`Company quantity refuses ${state} under lock before pricing and write`, async () => {
    const f = fixture({ state });
    const { errors } = await run(f);
    assert.ok(errors.length);
    assert.deepEqual(f.contexts, []);
    assert.deepEqual(f.updates, []);
    assert.ok(f.sequence.indexOf("lock") < f.sequence.indexOf("guard"));
    assert.equal(f.sequence.at(-1), "release");
  });

test("revoked buyer cannot reach prices or writes", async () => {
  const f = fixture({ revoked: true });
  const { errors } = await run(f);
  assert.ok(errors.length);
  assert.deepEqual(f.contexts, []);
  assert.deepEqual(f.updates, []);
});

test("missing calculated price and unavailable inventory refuse before writes", async () => {
  for (const options of [{ missingPrice: true }, { inventory: true }]) {
    const f = fixture(options);
    const { errors } = await run(f);
    assert.ok(errors.length);
    assert.deepEqual(f.updates, []);
  }
});

test("existing custom price stays custom without being replaced by variant pricing", async () => {
  const f = fixture({ custom: true });
  const { errors } = await run(f);
  assert.match(errors[0].error.message, /write boundary reached/);
  assert.equal(f.updates[0].unit_price, 90);
  assert.equal(f.updates[0].is_custom_price, true);
});

test("refresh failure compensates the native line update before releasing the cart lock", async () => {
  const f = fixture({ refreshFailure: true });
  const { errors } = await run(f);
  assert.match(errors[0].error.message, /refresh failed/);
  assert.equal(f.updates.length, 2);
  assert.equal(f.updates[0].quantity, 3);
  assert.equal(f.updates[0].unit_price, 42);
  assert.equal(f.updates[1].quantity, 1);
  assert.equal(f.updates[1].unit_price, 90);
  assert.deepEqual(
    f.sequence.filter((s) => ["write", "refresh", "release"].includes(s)),
    ["write", "refresh", "write", "release"],
  );
});

for (const options of [{ completed: true }, { wrongLine: true }])
  test(`invalid Company cart/line refuses before pricing: ${JSON.stringify(options)}`, async () => {
    const f = fixture(options);
    const { errors } = await run(f);
    assert.ok(errors.length);
    assert.deepEqual(f.contexts, []);
    assert.deepEqual(f.updates, []);
  });

test("zero quantity uses native deletion without a price lookup or a custom price write", async () => {
  const f = fixture();
  const { errors } = await workflow(f.container).run({
    input: { ...input, update: { quantity: 0 } },
    throwOnError: false,
  });
  assert.match(errors[0].error.message, /delete boundary reached/);
  assert.deepEqual(f.contexts, []);
  assert.deepEqual(f.updates, []);
  assert.ok(f.sequence.indexOf("guard") < f.sequence.indexOf("delete"));
  assert.equal(f.sequence.at(-1), "release");
});
