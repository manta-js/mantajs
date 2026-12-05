import type { ExecArgs } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import {
  createProductsWorkflow,
  createRegionsWorkflow,
  createSalesChannelsWorkflow,
  createStockLocationsWorkflow,
  createShippingOptionsWorkflow,
  createPriceListsWorkflow,
  createApiKeysWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
  linkSalesChannelsToStockLocationWorkflow,
  updateStoresWorkflow,
  createInventoryLevelsWorkflow,
} from "@medusajs/medusa/core-flows";
import { writeFile, readFile } from "node:fs/promises";
import path from "node:path";

export default async function seed({ container }: ExecArgs) {
  const db = new URL(process.env.DATABASE_URL!);
  if (
    !["localhost", "127.0.0.1"].includes(db.hostname) ||
    !["/medusa_b2b_demo", "/medusa_b2b_core_demo"].includes(db.pathname)
  )
    throw new Error(
      "Only an explicitly named local synthetic B2B demo may be seeded",
    );
  const b2b: any = container.resolve("b2b_core"),
    query = container.resolve(ContainerRegistrationKeys.QUERY);
  const fixtureFile = path.join(process.cwd(), ".demo.json");
  const companies = await b2b.listCompanies({
    slug: ["company-a", "company-b"],
  });
  if (companies.length) {
    try {
      const fixture = JSON.parse(await readFile(fixtureFile, "utf8"));
      if (
        companies.length === 2 &&
        companies.every((c) =>
          Object.values(fixture.company_ids).includes(c.id),
        )
      ) {
        console.log(
          "Demo already seeded; no writes. Reset the local database for a fresh revocation scenario.",
        );
        return;
      }
    } catch {}
    throw new Error(
      "Partial fixture exists. Reset only medusa_b2b_demo and migrate before retrying.",
    );
  }
  const existing = await query.graph({
    entity: "product",
    fields: ["id"],
    filters: { handle: "demo-canvas-bag" },
  });
  if (existing.data.length)
    throw new Error(
      "Partial demo seed; reset only medusa_b2b_demo before retrying",
    );
  // Create the marker first: a failed subsequent workflow will refuse an unsafe retry.
  const companyA = await b2b.createCompanies({
    name: "Company A",
    slug: "company-a",
    currency_code: "eur",
    status: "active",
  });
  const companyB = await b2b.createCompanies({
    name: "Company B",
    slug: "company-b",
    currency_code: "eur",
    status: "active",
  });
  const { result: channels } = await createSalesChannelsWorkflow(container).run(
    { input: { salesChannelsData: [{ name: "Synthetic Demo" }] } },
  );
  const channel = channels[0];
  const stores: any = container.resolve(Modules.STORE);
  const [store] = await stores.listStores();
  await updateStoresWorkflow(container).run({
    input: {
      selector: { id: store.id },
      update: {
        supported_currencies: [{ currency_code: "eur", is_default: true }],
        default_sales_channel_id: channel.id,
      },
    },
  });
  const { result: regions } = await createRegionsWorkflow(container).run({
    input: {
      regions: [
        {
          name: "Demo EU",
          currency_code: "eur",
          countries: ["fr"],
          payment_providers: ["pp_system_default"],
        },
      ],
    },
  });
  const region = regions[0];
  const tax: any = container.resolve(Modules.TAX);
  await tax.createTaxRegions({ country_code: "fr", provider_id: "tp_system" });
  const { result: locations } = await createStockLocationsWorkflow(
    container,
  ).run({
    input: {
      locations: [
        {
          name: "Synthetic Warehouse",
          address: {
            address_1: "1 Demo Street",
            city: "Paris",
            postal_code: "75001",
            country_code: "fr",
          },
        },
      ],
    },
  });
  const location = locations[0];
  await updateStoresWorkflow(container).run({
    input: {
      selector: { id: store.id },
      update: { default_location_id: location.id },
    },
  });
  await linkSalesChannelsToStockLocationWorkflow(container).run({
    input: { id: location.id, add: [channel.id] },
  });
  const fulfillment: any = container.resolve(Modules.FULFILLMENT),
    link: any = container.resolve(ContainerRegistrationKeys.LINK);
  const profile = await fulfillment.createShippingProfiles({
    name: "Demo Standard",
    type: "default",
  });
  const set = await fulfillment.createFulfillmentSets({
    name: "Demo Delivery",
    type: "shipping",
    service_zones: [
      { name: "France", geo_zones: [{ type: "country", country_code: "fr" }] },
    ],
  });
  await link.create([
    {
      [Modules.STOCK_LOCATION]: { stock_location_id: location.id },
      [Modules.FULFILLMENT]: { fulfillment_provider_id: "manual_manual" },
    },
    {
      [Modules.STOCK_LOCATION]: { stock_location_id: location.id },
      [Modules.FULFILLMENT]: { fulfillment_set_id: set.id },
    },
  ]);
  const { result: options } = await createShippingOptionsWorkflow(
    container,
  ).run({
    input: [
      {
        name: "Demo Free Delivery",
        service_zone_id: set.service_zones[0].id,
        shipping_profile_id: profile.id,
        provider_id: "manual_manual",
        type: {
          label: "Standard",
          description: "Synthetic demo shipping",
          code: "demo-standard",
        },
        price_type: "flat",
        prices: [{ amount: 0, currency_code: "eur" }],
        rules: [
          { attribute: "enabled_in_store", value: "true", operator: "eq" },
          { attribute: "is_return", value: "false", operator: "eq" },
        ],
      },
    ],
  });
  const { result: products } = await createProductsWorkflow(container).run({
    input: {
      products: [
        {
          title: "Demo Canvas Bag",
          handle: "demo-canvas-bag",
          status: "published",
          shipping_profile_id: profile.id,
          sales_channels: [{ id: channel.id }],
          options: [{ title: "Size", values: ["Standard"] }],
          variants: [
            {
              title: "Standard",
              sku: "DEMO-BAG-001",
              manage_inventory: true,
              options: { Size: "Standard" },
              prices: [{ amount: 100, currency_code: "eur" }],
            },
          ],
        },
      ],
    },
  });
  const product = products[0],
    variant = product.variants![0];
  const { data: variants } = await query.graph({
    entity: "product_variant",
    fields: ["id", "inventory_items.inventory_item_id"],
    filters: { id: variant.id },
  });
  await createInventoryLevelsWorkflow(container).run({
    input: {
      inventory_levels: variants[0].inventory_items!.map((item: any) => ({
        inventory_item_id: item.inventory_item_id,
        location_id: location.id,
        stocked_quantity: 10000,
      })),
    },
  });
  await createPriceListsWorkflow(container).run({
    input: {
      price_lists_data: [
        [companyA, 80],
        [companyB, 65],
      ].map(([company, amount]: any[]) => ({
        title: `${company.name} Demo Prices`,
        description: "Synthetic company-specific price list",
        status: "active",
        type: "override",
        rules: { company_id: [company.id] },
        prices: [{ variant_id: variant.id, currency_code: "eur", amount }],
      })),
    },
  });
  const auth: any = container.resolve(Modules.AUTH),
    customers: any = container.resolve(Modules.CUSTOMER),
    users: any = container.resolve(Modules.USER);
  async function identity(actorType: string, actor: any, password: string) {
    const result = await auth.register("emailpass", {
      body: { email: actor.email, password },
    });
    if (!result.success || !result.authIdentity)
      throw new Error(`Cannot create synthetic ${actorType} identity`);
    await auth.updateAuthIdentities({
      id: result.authIdentity.id,
      app_metadata: { [`${actorType}_id`]: actor.id },
    });
  }
  const alice = await customers.createCustomers({
    email: "alice@example.test",
    first_name: "Alice",
    last_name: "Demo",
    has_account: true,
  });
  const bob = await customers.createCustomers({
    email: "bob@example.test",
    first_name: "Bob",
    last_name: "Outsider",
    has_account: true,
  });
  const merchant = await users.createUsers({
    email: "demo-admin@example.test",
    first_name: "Demo",
    last_name: "Merchant",
  });
  await identity("customer", alice, "AliceDemo!2026");
  await identity("customer", bob, "BobDemo!2026");
  await identity("user", merchant, "DemoAdmin!2026");
  for (const company of [companyA, companyB]) {
    await b2b.createBuyers({
      company_id: company.id,
      customer_id: alice.id,
      active: true,
    });
    for (const kind of ["billing", "shipping"])
      await b2b.createCompanyAddresses({
        company_id: company.id,
        kind,
        label: `${company.name} ${kind}`,
        first_name: "Alice",
        last_name: "Demo",
        company: company.name,
        address_1: "1 Demo Street",
        city: "Paris",
        postal_code: "75001",
        country_code: "fr",
      });
  }
  const { result: keys } = await createApiKeysWorkflow(container).run({
    input: {
      api_keys: [
        {
          title: "Synthetic Demo Storefront",
          type: "publishable",
          created_by: merchant.id,
        },
      ],
    },
  });
  await linkSalesChannelsToApiKeyWorkflow(container).run({
    input: { id: keys[0].id, add: [channel.id] },
  });
  await writeFile(
    fixtureFile,
    JSON.stringify(
      {
        publishable_key: keys[0].token,
        region_id: region.id,
        sales_channel_id: channel.id,
        shipping_option_id: options[0].id,
        product_id: product.id,
        variant_id: variant.id,
        alice: { email: alice.email, password: "AliceDemo!2026" },
        company_ids: { A: companyA.id, B: companyB.id },
      },
      null,
      2,
    ),
    { mode: 0o600 },
  );
  console.log(
    "Synthetic local fixture ready. No merchant credentials are served by /demo/config.",
  );
}
