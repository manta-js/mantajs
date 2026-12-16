import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createMedusaContainer, Modules } from "@medusajs/framework/utils";
import { asValue } from "@medusajs/framework/awilix";
import { addCompanyCartLineItemsWorkflow as addWorkflow } from "../src/workflows/company-add-line-item";
import { updateCompanyCartWorkflow as updateWorkflow } from "../src/workflows/company-update-cart";

function fixture(options: { state?: string; revoked?: boolean; country?: string; existing?: boolean; refreshFailure?: boolean } = {}) {
  const sequence: string[] = [], prices: any[] = [], writes: any[] = [];
  const customer = { id: "customer", has_account: true, groups: [{ id: "personal" }] };
  const item = { id: "line", variant_id: "variant", quantity: 2, unit_price: 80, is_custom_price: false, metadata: {} };
  const cart = { id: "cart", email: "before@example.test", currency_code: "eur", customer_id: customer.id, customer,
    region_id: "region", region: { id: "region", name: "France", currency_code: "eur", countries: [{ iso_2: "fr" }] },
    sales_channel_id: "channel", items: options.existing ? [item] : [], metadata: {}, locale: null,
    shipping_address: { id: "address", country_code: "fr", city: "Paris" } };
  const variant = { id: "variant", title: "Standard", manage_inventory: false, inventory_items: [], product: {
    id: "product", title: "Bag", status: "published", discountable: true, shipping_profile: { id: "profile" },
  } };
  const container = createMedusaContainer();
  container.register({
    logger: asValue({ debug() {}, error() {}, info() {}, warn() {} }),
    [Modules.LOCKING]: asValue({ acquire: async () => { sequence.push("lock"); }, release: async () => { sequence.push("release"); } }),
    [Modules.CUSTOMER]: asValue({ retrieveCustomer: async () => customer }),
    [Modules.SALES_CHANNEL]: asValue({ retrieveSalesChannel: async () => ({ id: "channel", is_disabled: false }), listSalesChannels: async () => [{ id: "channel", is_disabled: false }] }),
    b2b_core: asValue({
      listCheckoutAttempts: async () => [],
      retrieveCompany: async () => ({ id: "company", status: "active", currency_code: "eur" }),
      listBuyers: async () => options.revoked ? [] : [{ company_id: "company", customer_id: "customer", active: true, role: "member" }],
      listCartContexts: async () => [{ company_id: "company", cart_id: "cart" }], getCompanyGroupIds: async () => ["reseller"],
      getPurchaseState: async () => { sequence.push("guard"); if (options.refreshFailure && writes.length) throw new Error("refresh failed"); return { state: options.state ?? "open" }; },
    }),
    query: asValue({ graph: async (config: any) => {
      if (config.entity === "variants") return { data: [structuredClone(variant)] };
      if (config.entity === "variant") return { data: [{ id: "variant", price_set: { id: "pset" } }] };
      return { data: [structuredClone(cart)] };
    } }),
    [Modules.PRICING]: asValue({ calculatePrices: async (_selector: any, config: any) => {
      prices.push(config.context); return [{ id: "pset", calculated_amount: config.context.quantity >= 5 ? 70 : 80,
        original_amount: 100, is_calculated_price_tax_inclusive: true, calculated_price: { price_list_type: "sale" } }];
    } }),
    [Modules.CART]: asValue({
      listLineItems: async () => options.existing ? [structuredClone(item)] : [],
      addLineItems: async (items: any) => { sequence.push("write"); writes.push(items); if (!options.refreshFailure) throw new Error("write boundary"); return items.map((item: any) => ({ id: "created", ...item })); },
      updateLineItems: async (items: any) => { sequence.push("write"); writes.push(items); if (!options.refreshFailure) throw new Error("write boundary"); return items.map((item: any) => ({ id: "created", ...item })); },
      deleteLineItems: async () => { sequence.push("delete"); },
      listCarts: async () => [cart], listAddresses: async () => [cart.shipping_address], updateAddresses: async () => [],
      updateCarts: async (items: any) => { sequence.push("write"); writes.push(items); if (!options.refreshFailure) throw new Error("write boundary"); return items.map((item: any) => ({ id: "created", ...item })); },
    }),
  });
  return { container, sequence, prices, writes, cart };
}
const company = { company_id: "company", customer_id: "customer", cart_id: "cart" };
const addInput = { ...company, items: [{ variant_id: "variant", quantity: 3 }] };
const runAdd = (f: ReturnType<typeof fixture>) => addWorkflow(f.container).run({ input: addInput, throwOnError: false });
const runUpdate = (f: ReturnType<typeof fixture>, update: any = { email: "after@example.test" }) => updateWorkflow(f.container).run({ input: { ...company, update }, throwOnError: false });

for (const state of ["held", "transferred"])
  for (const operation of ["add", "contact"])
    test(`${operation} refuses ${state} before Company pricing/write`, async () => {
      const f = fixture({ state });
      const { errors } = await (operation === "add" ? runAdd(f) : runUpdate(f));
      assert.ok(errors.length);
      assert.deepEqual(f.prices, []); assert.deepEqual(f.writes, []);
      assert.ok(f.sequence.indexOf("lock") < f.sequence.indexOf("guard"));
      assert.equal(f.sequence.at(-1), "release");
    });

test("Company add prices merged quantity using Company context and no personal groups", async () => {
  const f = fixture({ existing: true });
  const { errors } = await runAdd(f);
  assert.match(errors[0].error.message, /write boundary/);
  assert.equal(f.prices[0].quantity, 5);
  assert.equal(f.prices[0].company_id, "company");
  assert.deepEqual(f.prices[0].customer.groups, []);
  assert.deepEqual(f.cart.customer.groups, [{ id: "personal" }]);
  assert.equal(Number(f.writes[0][0].quantity), 5);
  assert.equal(f.writes[0][0].unit_price, 70);
  assert.equal(f.writes[0][0].is_tax_inclusive, true);
});

test("Company contact preserves identity/currency/channel and normalizes its shipping country", async () => {
  const f = fixture();
  const { errors } = await runUpdate(f, { email: "after@example.test", shipping_address: { country_code: "FR", city: "Lyon" } });
  assert.match(errors[0].error.message, /write boundary/);
  assert.equal(f.writes[0][0].shipping_address.country_code, "fr");
  assert.equal(f.writes[0][0].customer_id, undefined);
  assert.equal(f.writes[0][0].sales_channel_id, undefined);
  assert.equal(f.writes[0][0].currency_code, "eur");
});

for (const operation of ["add", "contact"])
  test(`${operation} refuses revoked Buyer before pricing/write`, async () => {
    const f = fixture({ revoked: true });
    const { errors } = await (operation === "add" ? runAdd(f) : runUpdate(f));
    assert.ok(errors.length); assert.deepEqual(f.prices, []); assert.deepEqual(f.writes, []);
  });

test("contact refuses foreign shipping country before cart write", async () => {
  const f = fixture(); const { errors } = await runUpdate(f, { shipping_address: { country_code: "us" } });
  assert.match(errors[0].error.message, /within region/); assert.deepEqual(f.writes, []);
});


test("Company add compensates created lines on refresh failure before releasing the lock", async () => {
  const f = fixture({ refreshFailure: true });
  const { errors } = await runAdd(f);
  assert.match(errors[0].error.message, /refresh failed/);
  assert.ok(f.sequence.includes("delete"));
  assert.ok(f.sequence.indexOf("delete") < f.sequence.lastIndexOf("release"));
});

test("Company contact compensates email and address references on refresh failure", async () => {
  const f = fixture({ refreshFailure: true });
  const { errors } = await runUpdate(f);
  assert.match(errors[0].error.message, /refresh failed/);
  assert.equal(f.writes[0][0].email, "after@example.test");
  assert.ok(f.writes.some((batch) => batch[0].email === "before@example.test"));
  assert.equal(f.writes.at(-1)[0].shipping_address_id, "address");
  assert.equal(f.writes.at(-1)[0].billing_address_id, null);
  assert.equal(f.sequence.at(-1), "release");
});

test("Company Store add rejects custom prices and contact rejects immutable cart attributes", async () => {
  const f = fixture();
  const add = await addWorkflow(f.container).run({ input: { ...company, items: [{ variant_id: "variant", quantity: 1, unit_price: 1 }] } as any, throwOnError: false });
  assert.ok(add.errors.length); assert.deepEqual(f.prices, []); assert.deepEqual(f.writes, []);
  const updated = await runUpdate(f, { region_id: "other", sales_channel_id: "other" });
  assert.ok(updated.errors.length); assert.deepEqual(f.writes, []);
});
