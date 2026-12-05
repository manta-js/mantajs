import { profile } from "../lib/starter";
import { initialCommerceMode } from "../lib/commerce-mode";
import { updateCommerceSettingsWorkflow } from "@mantajs/core/workflows";
import type { ExecArgs } from "@medusajs/framework/types";
import {
  ContainerRegistrationKeys,
  Modules,
  PriceListType,
  PriceListStatus,
  ProductStatus,
} from "@medusajs/framework/utils";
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
    db.pathname !== `/b2b_starter_${profile.id.replaceAll("-", "_")}`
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
        companies.every((c: { id: string }) =>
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
  const shippingProfile = await fulfillment.createShippingProfiles({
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
        shipping_profile_id: shippingProfile.id,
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
          status: ProductStatus.PUBLISHED,
          shipping_profile_id: shippingProfile.id,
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
    if (!profile.automatic || company.id === companyA.id)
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
        phone: "+33123456789",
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
  const colleague = await customers.createCustomers({
    email: "colleague@example.test",
    first_name: "Camille",
    last_name: "Martin",
    has_account: true,
  });
  await identity("customer", colleague, "ColleagueDemo!2026");
  await b2b.createBuyers({
    company_id: companyA.id,
    customer_id: colleague.id,
    active: true,
  });
  const group = await b2b.createCompanyGroups({
    name: "Approved professional accounts",
  });
  const professionalCompanies = !profile.professional
    ? []
    : profile.id === "complete-commerce"
      ? [companyB]
      : [companyA, companyB];
  for (const c of professionalCompanies)
    await b2b.createCompanyGroupMemberships({
      company_id: c.id,
      company_group_id: group.id,
    });
  if (profile.professional) {
    const priceList = {
      title: "Professional reference",
      description: "Managed by this starter",
      status: PriceListStatus.ACTIVE,
      type: PriceListType.OVERRIDE,
      rules: { company_group_ids: [group.id] },
      prices: profile.automatic
        ? [
            {
              variant_id: variant.id,
              currency_code: "eur",
              amount: 80,
              min_quantity: 1,
              max_quantity: 9,
            },
            {
              variant_id: variant.id,
              currency_code: "eur",
              amount: 70,
              min_quantity: 10,
            },
          ]
        : [{ variant_id: variant.id, currency_code: "eur", amount: 80 }],
    };
    await createPriceListsWorkflow(container).run({
      input: { price_lists_data: [priceList] },
    });
  }
  if (profile.automatic) {
    const priceList = {
      title: "Company B contract",
      description: "Negotiated company terms",
      status: PriceListStatus.ACTIVE,
      type: PriceListType.OVERRIDE,
      rules: { company_id: [companyB.id], company_group_ids: [group.id] },
      prices: [{ variant_id: variant.id, currency_code: "eur", amount: 65 }],
    };
    await createPriceListsWorkflow(container).run({
      input: { price_lists_data: [priceList] },
    });
  }
  let professionalChannel = channel;
  if (profile.mixed) {
    const { result } = await createSalesChannelsWorkflow(container).run({
      input: { salesChannelsData: [{ name: "Professional collection" }] },
    });
    professionalChannel = result[0];
    await linkSalesChannelsToStockLocationWorkflow(container).run({
      input: { id: location.id, add: [professionalChannel.id] },
    });
    await linkSalesChannelsToApiKeyWorkflow(container).run({
      input: { id: keys[0].id, add: [professionalChannel.id] },
    });
    await link.create({
      [Modules.PRODUCT]: { product_id: product.id },
      [Modules.SALES_CHANNEL]: { sales_channel_id: professionalChannel.id },
    });
  }
  const { result: extraProducts } = await createProductsWorkflow(container).run(
    {
      input: {
        products: [
          {
            title: "Collection publique",
            handle: "public-collection",
            status: ProductStatus.PUBLISHED,
            sales_channels: [{ id: channel.id }],
            options: [{ title: "Format", values: ["Standard"] }],
            variants: [
              {
                title: "Standard",
                sku: "STARTER-PUBLIC",
                manage_inventory: false,
                options: { Format: "Standard" },
                prices: [{ currency_code: "eur", amount: 45 }],
              },
            ],
          },
          {
            title: "Collection professionnelle",
            handle: "professional-collection",
            status: ProductStatus.PUBLISHED,
            sales_channels: [{ id: professionalChannel.id }],
            options: [{ title: "Format", values: ["Standard"] }],
            variants: [
              {
                title: "Standard",
                sku: "STARTER-PRO",
                manage_inventory: false,
                options: { Format: "Standard" },
                prices: [{ currency_code: "eur", amount: 120 }],
              },
            ],
          },
        ].map((p) => ({ ...p, shipping_profile_id: shippingProfile.id })),
      },
    },
  );
  const promotion = container.resolve<any>(Modules.PROMOTION);
  for (const [code, attribute, values, automatic, value] of [
    ["COMPANY10", "commerce_type", ["b2b"], false, 10],
    ["PERSONAL5", "commerce_type", ["b2c"], false, 5],
    ["AUTO-PRO", "company_group_ids", [group.id], true, 2],
  ] as any[])
    await promotion.createPromotions({
      code,
      type: "standard",
      status: "active",
      is_automatic: automatic,
      rules: [{ attribute, operator: "in", values }],
      application_method: {
        type: "percentage",
        target_type: "items",
        allocation: "across",
        value,
      },
    });
  if (profile.quotes) {
    await container
      .resolve<any>("b2b_company_payment_options")
      .createPaymentShopCatalogs({
        scope: "shop",
        version: 1,
        methods: [
          {
            code: "manual",
            label: "Paiement de démonstration",
            provider_id: "pp_system_default",
            kind: "immediate",
            default_enabled: true,
          },
        ],
      });
    await container
      .resolve<any>("b2b_proposition_management")
      .createQuoteSettings({
        id: "default",
        merchant_initiated: true,
        customer_initiated: true,
      });
  }
  await updateCommerceSettingsWorkflow(container).run({
    input: { mode: initialCommerceMode(profile) },
  });
  await writeFile(
    fixtureFile,
    JSON.stringify(
      {
        publishable_key: keys[0].token,
        professional_group_id: group.id,
        proposition_demo: profile.quotes,
        professional_channel_id: professionalChannel.id,
        customer_ids: { alice: alice.id, bob: bob.id, colleague: colleague.id },
        extra_products: extraProducts.map((p) => ({
          id: p.id,
          variant_id: p.variants![0].id,
        })),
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
