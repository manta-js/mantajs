import assert from "node:assert/strict";
import test from "node:test";
import { validateNativeDraftOffer, validateCommercial } from "../../src/negotiation/lib/commerce";

function fixture() {
  const company: any = { id: "company_a", status: "active", currency_code: "eur" };
  const region: any = { id: "region_a", currency_code: "eur" };
  const channel: any = { id: "channel_a", is_disabled: false };
  const variants: any[] = ["a", "b"].map((id) => ({ id,
    product: { status: "published", sales_channels: [{ id: channel.id }], shipping_profile: { id: `profile_${id}` } } }));
  const options: any = { ship_a: { id: "ship_a", shipping_profile_id: "profile_a" }, ship_b: { id: "ship_b", shipping_profile_id: "profile_b" } };
  const native: any = { region_id: region.id, sales_channel_id: channel.id, currency_code: "eur",
    items: [{ variant_id: "a", quantity: 2, unit_price: 12, requires_shipping: true },
      { variant_id: "a", quantity: 1, unit_price: 10, requires_shipping: true },
      { variant_id: "b", quantity: 1, unit_price: 20, requires_shipping: true },
      { title: "Native custom item", quantity: 1, unit_price: 5, requires_shipping: true }],
    shipping_methods: [{ shipping_option_id: "ship_a", amount: 5 }, { shipping_option_id: "ship_b", amount: 7 }] };
  const scope: any = { resolve: (key: string) => ({
    b2b_core: { retrieveCompany: async () => company, listCompanyAddresses: async ({ company_id, kind }: any) => {
      assert.equal(company_id, company.id);
      return kind === "billing" ? [{ id: "company_address", address_1: "Company address", kind: "billing" }] : [];
    } },
    region: { retrieveRegion: async () => region },
    fulfillment: { retrieveShippingOption: async (id: string) => { if (!options[id]) throw new Error("Shipping option missing"); return options[id]; } },
    query: { graph: async ({ entity, filters }: any) => entity === "sales_channel"
      ? { data: channel.id === filters.id ? [channel] : [] }
      : { data: variants.filter((v) => filters.id.includes(v.id)) } },
  } as any)[key] };
  return { scope, company, region, channel, variants, options, native };
}

test("native offer accepts duplicate variants, custom lines and multiple covered shipping profiles", async () => {
  const f = fixture();
  await validateNativeDraftOffer(f.scope, f.company.id, f.native);
});

test("manual delivery accepts native custom physical items and multiple profiles", async () => {
  const f = fixture();
  f.native.shipping_methods = [{ name: "Agreed manual delivery", amount: 10, is_custom_amount: true }];
  await validateNativeDraftOffer(f.scope, f.company.id, f.native);
  f.native.items = [{ title: "Custom service", quantity: 0.5, unit_price: 0, requires_shipping: false }];
  f.native.shipping_methods = [];
  await validateNativeDraftOffer(f.scope, f.company.id, f.native);
});

test("native publication rejects inactive Company, currency mismatch and disabled or missing channel", async () => {
  for (const change of [
    (f: any) => { f.company.status = "suspended"; },
    (f: any) => { f.company.currency_code = "usd"; },
    (f: any) => { f.native.currency_code = "usd"; },
    (f: any) => { f.channel.is_disabled = true; },
    (f: any) => { f.native.sales_channel_id = "unknown"; },
  ]) {
    const f = fixture(); change(f);
    await assert.rejects(validateNativeDraftOffer(f.scope, f.company.id, f.native));
  }
});

test("every catalogue variant remains published and in the selected channel", async () => {
  for (const change of [
    (f: any) => { f.variants[1].product.status = "draft"; },
    (f: any) => { f.variants[1].product.sales_channels = []; },
    (f: any) => { f.variants.pop(); },
  ]) {
    const f = fixture(); change(f);
    await assert.rejects(validateNativeDraftOffer(f.scope, f.company.id, f.native), /available|catalogue/i);
  }
});

test("each physical profile must be covered; custom pricing cannot widen an option profile", async () => {
  const f = fixture();
  f.native.shipping_methods = [{ shipping_option_id: "ship_a", is_custom_amount: true, amount: 1 }];
  await assert.rejects(validateNativeDraftOffer(f.scope, f.company.id, f.native), /profile|delivery/i);
  f.native.shipping_methods = [];
  await assert.rejects(validateNativeDraftOffer(f.scope, f.company.id, f.native), /delivery/i);
  f.native.shipping_methods = [{ shipping_option_id: "deleted_option" }];
  await assert.rejects(validateNativeDraftOffer(f.scope, f.company.id, f.native), /missing/i);
});

test("native line quantities and prices reject nonfinite or invalid amounts", async () => {
  for (const [key, value] of [["quantity", 0], ["quantity", -1], ["quantity", Infinity], ["unit_price", -1], ["unit_price", NaN], ["unit_price", Infinity], ["unit_price", null]] as const) {
    const f = fixture(); f.native.items[0][key] = value;
    await assert.rejects(validateNativeDraftOffer(f.scope, f.company.id, f.native), /quantity|price/i);
  }
});

test("Company native address fallback remains valid and missing Company addresses refuse publication", async () => {
  const f = fixture();
  const original = f.scope.resolve;
  f.scope.resolve = (key: string) => key === "b2b_core" ? { ...original(key), listCompanyAddresses: async () => [] } : original(key);
  await assert.rejects(validateNativeDraftOffer(f.scope, f.company.id, f.native), /address/i);
});

test("legacy editor still refuses duplicate variants", async () => {
  const f = fixture();
  const original = f.scope.resolve;
  f.scope.resolve = (key: string) => key === "b2b_core" ? { ...original(key), listCompanyAddresses: async () => [{ id: "company_address" }] } : original(key);
  await assert.rejects(validateCommercial(f.scope, f.company.id, { ...f.native, shipping_option_id: "ship_a" }), /once/);
});

test("merchant publication can defer physical delivery selection to checkout", async () => {
  const f = fixture();
  f.native.shipping_methods = [];
  await validateNativeDraftOffer(f.scope, f.company.id, f.native, { requireDelivery: false });
  await assert.rejects(validateNativeDraftOffer(f.scope, f.company.id, f.native), /delivery/i);
});
