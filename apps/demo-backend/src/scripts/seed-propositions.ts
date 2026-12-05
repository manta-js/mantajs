import type { ExecArgs } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import {
  createProductsWorkflow,
  updateRegionsWorkflow,
  createShippingOptionsWorkflow,
  createPromotionsWorkflow,
} from "@medusajs/medusa/core-flows";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
export default async function seedPropositions({ container }: ExecArgs) {
  const db = new URL(process.env.DATABASE_URL!);
  if (
    !["localhost", "127.0.0.1"].includes(db.hostname) ||
    db.pathname != "/medusa_b2b_demo"
  )
    throw new Error("Only local demo database");
  const fixturePath =
    process.env.DEMO_FIXTURE_PATH || path.join(process.cwd(), ".demo.json");
  const f = JSON.parse(await readFile(fixturePath, "utf8"));
  const core: any = container.resolve("b2b_core"),
    policy: any = container.resolve("b2b_company_payment_options");
  const card = {
    code: "card",
    label: "Carte — simulation",
    provider_id: "pp_demo-card_demo",
    kind: "immediate",
  };
  const bank = {
    code: "bank_transfer",
    label: "Virement bancaire — simulation",
    provider_id: "pp_demo-bank_demo",
    kind: "deferred",
    instructions:
      "DÉMONSTRATION : aucun virement réel. Coordonnées bancaires fictives ; paiement en attente de rapprochement.",
  };
  for (const [name, id] of Object.entries(f.company_ids) as [
    string,
    string,
  ][]) {
    const [p] = await policy.listCompanyPaymentPolicies({ company_id: id });
    const methods = name === "A" ? [card, bank] : [card];
    if (p)
      await policy.updateCompanyPaymentPolicies({
        id: p.id,
        methods,
        version: p.version + 1,
      });
    else
      await policy.createCompanyPaymentPolicies({
        company_id: id,
        methods,
        version: 1,
      });
  }
  await updateRegionsWorkflow(container).run({
    input: {
      selector: { id: f.region_id },
      update: {
        countries: ["fr", "de", "us"],
        payment_providers: [
          "pp_system_default",
          "pp_demo-card_demo",
          "pp_demo-bank_demo",
          "pp_bank-transfer_bank",
        ],
      },
    },
  });
  const tax: any = container.resolve(Modules.TAX);
  for (const country of ["fr", "de", "us"]) {
    const [r] = await tax.listTaxRegions({ country_code: country });
    if (r) await tax.updateTaxRegions({ id: r.id, provider_id: "tp_demo-tax" });
    else
      await tax.createTaxRegions({
        country_code: country,
        provider_id: "tp_demo-tax",
      });
  }
  const addresses: Record<string, any> = {};
  for (const [name, id] of Object.entries(f.company_ids) as [
    string,
    string,
  ][]) {
    addresses[name] = {};
    for (const [country, city, postal] of [
      ["fr", "Paris", "75001"],
      ["de", "Berlin", "10115"],
      ["us", "New York", "10001"],
    ]) {
      const label = `Proposition ${country.toUpperCase()}`;
      let [a] = await core.listCompanyAddresses({ company_id: id, label });
      if (!a)
        a = await core.createCompanyAddresses({
          company_id: id,
          kind: "shipping",
          label,
          first_name: "Alice",
          last_name: "Demo",
          company: `Company ${name}`,
          address_1: "1 Synthetic Proposal Street",
          city,
          postal_code: postal,
          country_code: country,
        });
      addresses[name][country] = a.id;
    }
  }
  const fulfillment: any = container.resolve(Modules.FULFILLMENT),
    stock: any = container.resolve(Modules.STOCK_LOCATION),
    link: any = container.resolve(ContainerRegistrationKeys.LINK),
    query: any = container.resolve(ContainerRegistrationKeys.QUERY);
  const [warehouse] = await stock.listStockLocations({
    name: "Synthetic Warehouse",
  });
  let [set] = await fulfillment.listFulfillmentSets(
    { name: "Proposal Delivery" },
    { relations: ["service_zones"] },
  );
  if (!set) {
    set = await fulfillment.createFulfillmentSets({
      name: "Proposal Delivery",
      type: "shipping",
      service_zones: [
        {
          name: "Proposal Countries",
          geo_zones: ["fr", "de", "us"].map((country_code) => ({
            type: "country",
            country_code,
          })),
        },
      ],
    });
    await link.create({
      [Modules.STOCK_LOCATION]: { stock_location_id: warehouse.id },
      [Modules.FULFILLMENT]: { fulfillment_set_id: set.id },
    });
  }
  const { data: products } = await query.graph({
    entity: "product",
    fields: ["id", "shipping_profile.id"],
    filters: { id: f.product_id },
  });
  let [shipping] = await fulfillment.listShippingOptions({
    name: "Proposal Standard Delivery",
  });
  if (!shipping) {
    const { result } = await createShippingOptionsWorkflow(container).run({
      input: [
        {
          name: "Proposal Standard Delivery",
          service_zone_id: set.service_zones[0].id,
          shipping_profile_id: products[0].shipping_profile.id,
          provider_id: "manual_manual",
          type: {
            label: "Standard",
            description: "Native synthetic proposal delivery",
            code: "proposal-standard",
          },
          price_type: "flat",
          prices: [{ amount: 12, currency_code: "eur" }],
          rules: [
            { attribute: "enabled_in_store", operator: "eq", value: "true" },
            { attribute: "is_return", operator: "eq", value: "false" },
          ],
        },
      ],
    });
    shipping = result[0];
  }
  const promotions: any = container.resolve(Modules.PROMOTION);
  let [promo] = await promotions.listPromotions({ code: "PROPOSITION10" });
  if (!promo) {
    const { result } = await createPromotionsWorkflow(container).run({
      input: {
        promotionsData: [
          {
            code: "PROPOSITION10",
            type: "standard",
            status: "active",
            is_automatic: false,
            application_method: {
              type: "percentage",
              target_type: "items",
              allocation: "across",
              value: 10,
            },
          },
        ],
      },
    });
    promo = result[0];
  }
  let { data: extras } = await query.graph({
    entity: "product",
    fields: ["id", "variants.id"],
    filters: { handle: "demo-proposal-accessory" },
  });
  if (!extras.length) {
    const { result } = await createProductsWorkflow(container).run({
      input: {
        products: [
          {
            title: "Demo Proposal Accessory",
            handle: "demo-proposal-accessory",
            status: "published",
            shipping_profile_id: products[0].shipping_profile.id,
            sales_channels: [{ id: f.sales_channel_id }],
            options: [{ title: "Size", values: ["Standard"] }],
            variants: [
              {
                title: "Standard",
                sku: "PROPOSAL-ACCESSORY",
                manage_inventory: false,
                options: { Size: "Standard" },
                prices: [{ currency_code: "eur", amount: 40 }],
              },
            ],
          },
        ],
      },
    });
    extras = result;
  }
  f.default_payment_provider_id = card.provider_id;
  f.proposition_demo = {
    extra_variant_id: extras[0].variants[0].id,
    region_id: f.region_id,
    sales_channel_id: f.sales_channel_id,
    variant_id: f.variant_id,
    shipping_option_id: shipping.id,
    promo_code: promo.code,
    addresses,
    payment_options: [card, bank],
    tax_profiles: {
      [f.company_ids.A]: {
        vat: {
          country_code: "de",
          verified: true,
          number: "DE-SYNTHETIC-NOT-VALID",
        },
        exports_verified: ["us"],
      },
      [f.company_ids.B]: { vat: { verified: false }, exports_verified: ["us"] },
    },
    tax_notice:
      "Synthetic assumptions only: FR20%; DE verified exemption; DE unverified20% assumption; US evidenced export0%. Original cart fixture remains neutral.",
  };
  await writeFile(fixturePath, JSON.stringify(f, null, 2) + "\n");
  console.log(
    "Proposition demo seeded: policies A card/bank, B card; shared country addresses, native shipping12EUR, promotion10%, synthetic tax profiles.",
  );
}
