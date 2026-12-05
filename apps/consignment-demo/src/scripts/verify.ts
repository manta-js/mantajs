import type { ExecArgs } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export default async function verify({ container }: ExecArgs) {
  const db = new URL(process.env.DATABASE_URL!);
  assert.ok(["localhost", "127.0.0.1"].includes(db.hostname));
  assert.equal(db.pathname, "/medusa_b2b_consignment_import");
  const episode = path.resolve(process.env.CONSIGNMENT_ARTIFACT_ROOT!);
  const fixture = JSON.parse(await readFile(".fixture.json", "utf8"));
  const query = container.resolve(ContainerRegistrationKeys.QUERY);
  const { data: products } = await query.graph({
    entity: "product",
    fields: [
      "id",
      "title",
      "variants.id",
      "variants.title",
      "variants.manage_inventory",
      "variants.price_set.prices.*",
      "variants.inventory_items.inventory_item_id",
      "sales_channels.id",
    ],
  });
  assert.equal(products.length, 1);
  const product: any = products[0];
  assert.equal(product.title, "Basket Runner");
  assert.equal(product.variants.length, 1);
  const variant = product.variants[0];
  assert.equal(variant.title, "Basket Runner 42");
  assert.equal(variant.manage_inventory, true);
  assert.deepEqual(
    variant.inventory_items.map((i: any) => i.inventory_item_id),
    [fixture.inventory_item_id],
  );
  const prices = variant.price_set.prices;
  assert.equal(prices.length, 1);
  assert.equal(Number(prices[0].amount), 80);
  assert.equal(prices[0].currency_code, "eur");
  assert.deepEqual(
    product.sales_channels.map((c: any) => c.id),
    [fixture.sales_channel_id],
  );
  const inventory: any = container.resolve(Modules.INVENTORY);
  const levels = await inventory.listInventoryLevels({
    inventory_item_id: fixture.inventory_item_id,
  });
  assert.equal(levels.length, 4);
  const { data: locations } = await query.graph({
    entity: "stock_location",
    fields: [
      "id",
      "name",
      "address.*",
      "sales_channels.id",
      "sales_channels.name",
    ],
  });
  assert.equal(locations.length, 4);
  const summary = locations
    .map((l: any) => {
      const expected = fixture.locations[l.name];
      assert.ok(expected);
      assert.equal(l.id, expected.id);
      const level = levels.find((i: any) => i.location_id === l.id);
      assert.ok(level);
      assert.equal(Number(level.stocked_quantity), expected.quantity);
      assert.equal(Number(level.reserved_quantity), 0);
      const web = l.name.startsWith("Warehouse");
      assert.deepEqual(
        l.sales_channels.map((c: any) => c.id),
        web ? [fixture.sales_channel_id] : [],
      );
      return {
        name: l.name,
        stocked_quantity: Number(level.stocked_quantity),
        reserved_quantity: Number(level.reserved_quantity),
        web_connected: web,
        address: l.address,
      };
    })
    .sort((a: any, b: any) => a.name.localeCompare(b.name));
  const channels: any = container.resolve(Modules.SALES_CHANNEL);
  const channelRows = await channels.listSalesChannels();
  assert.equal(channelRows.length, 1);
  assert.equal(channelRows[0].name, "Web Sales Channel");
  const companies = await (
    container.resolve("b2b_core") as any
  ).listCompanies();
  assert.equal(companies.length, 1);
  assert.equal(companies[0].slug, "atlas-synthetic");
  const customers = await (
    container.resolve(Modules.CUSTOMER) as any
  ).listCustomers();
  assert.equal(customers.length, 0);
  const users = await (container.resolve(Modules.USER) as any).listUsers();
  assert.equal(users.length, 1);
  assert.equal(users[0].email, "demo-admin@example.test");
  const stores = await (container.resolve(Modules.STORE) as any).listStores(
    {},
    { relations: ["supported_currencies"] },
  );
  assert.ok(
    stores[0].supported_currencies.some(
      (c: any) => c.currency_code === "eur" && c.is_default,
    ),
  );
  assert.equal(
    stores[0].default_location_id,
    fixture.locations["Warehouse North"].id,
  );
  assert.equal(stores[0].default_sales_channel_id, fixture.sales_channel_id);
  const { data: regions } = await query.graph({
    entity: "region",
    fields: ["id", "currency_code", "countries.iso_2", "payment_providers.id"],
  });
  assert.equal(regions.length, 1);
  assert.equal(regions[0].currency_code, "eur");
  assert.deepEqual(
    regions[0].countries.map((c: any) => c.iso_2),
    ["fr"],
  );
  assert.ok(regions[0].payment_providers);
  assert.deepEqual(
    regions[0].payment_providers.map((p: any) => p.id),
    ["pp_system_default"],
  );
  const tax: any = container.resolve(Modules.TAX);
  const taxRegions = await tax.listTaxRegions();
  assert.equal(taxRegions.length, 1);
  assert.equal(taxRegions[0].provider_id, "tp_system");
  const rates = await tax.listTaxRates({ tax_region_id: taxRegions[0].id });
  assert.ok(rates.some((r: any) => r.is_default && Number(r.rate) === 0));
  const creds = JSON.parse(
    await readFile(path.join(episode, ".private/credentials.json"), "utf8"),
  );
  const login = await (container.resolve(Modules.AUTH) as any).authenticate(
    "emailpass",
    { body: { email: creds.email, password: creds.password } },
  );
  assert.equal(login.success, true);
  assert.equal(login.authIdentity.app_metadata.user_id, users[0].id);
  const report = {
    checked_at: new Date().toISOString(),
    database: "medusa_b2b_consignment_import",
    product: "Basket Runner",
    variant: "Basket Runner 42",
    manage_inventory: true,
    price: { amount: 80, currency: "eur" },
    locations: summary,
    sales_channels: ["Web Sales Channel"],
    companies: 1,
    customers: 0,
    admin_auth_service: true,
    native_region: "France / EUR",
    tax: "Synthetic zero tax / tp_system",
    fixture,
  };
  await writeFile(
    path.join(episode, "preuves/setup/native-verification.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log(
    "PASS: native product/price/inventory, four exact levels, two warehouse-only web associations, synthetic Core Company, synthetic Admin auth, EUR/France/tax.",
  );
}
