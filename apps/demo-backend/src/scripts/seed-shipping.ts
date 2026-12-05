import type { ExecArgs } from "@medusajs/framework/types";
import { Modules, ContainerRegistrationKeys } from "@medusajs/framework/utils";
import {
  createShippingOptionsWorkflow,
  updateProductsWorkflow,
} from "@medusajs/medusa/core-flows";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
export default async function seedShipping({ container }: ExecArgs) {
  const db = new URL(process.env.DATABASE_URL!);
  if (
    !["localhost", "127.0.0.1"].includes(db.hostname) ||
    db.pathname != "/medusa_b2b_demo"
  )
    throw new Error("Only local demo database");
  const location =
      process.env.DEMO_FIXTURE_PATH || path.join(process.cwd(), ".demo.json"),
    f = JSON.parse(await readFile(location, "utf8"));
  const products: any = container.resolve(Modules.PRODUCT),
    shipping: any = container.resolve("weight_shipping"),
    fulfillment: any = container.resolve(Modules.FULFILLMENT),
    query: any = container.resolve(ContainerRegistrationKeys.QUERY);
  await products.updateProductVariants(f.variant_id, { weight: 1000 });
  await products.updateProductVariants(f.proposition_demo.extra_variant_id, {
    weight: 250,
  });
  let [card] = await shipping.listWeightRateCards({
    name: "Demo country and weight rates",
  });
  if (!card) {
    card = await shipping.createWeightRateCards({
      name: "Demo country and weight rates",
    });
    const version = await shipping.addVersion(card.id, {
      currency_code: "eur",
      is_tax_inclusive: false,
      zones: [
        {
          name: "France and Germany",
          countries: ["fr", "de"],
          bands: [
            { min_weight: 0, max_weight: 3000, amount: 12 },
            { min_weight: 3000, max_weight: 5000, amount: 18 },
            { min_weight: 5000, max_weight: 10000, amount: 25 },
          ],
        },
        {
          name: "United States",
          countries: ["us"],
          bands: [
            { min_weight: 0, max_weight: 3000, amount: 30 },
            { min_weight: 3000, max_weight: 5000, amount: 45 },
            { min_weight: 5000, max_weight: 10000, amount: 60 },
          ],
        },
      ],
    });
    card = await shipping.publishVersion(card.id, version.id);
  }
  const {
    data: [product],
  } = await query.graph({
    entity: "product",
    fields: ["id", "shipping_profile.id"],
    filters: { id: f.product_id },
  });
  const {
    data: [extra],
  } = await query.graph({
    entity: "product_variant",
    fields: ["id", "product.id"],
    filters: { id: f.proposition_demo.extra_variant_id },
  });
  await updateProductsWorkflow(container).run({
    input: {
      products: [
        {
          id: extra.product.id,
          shipping_profile_id: product.shipping_profile.id,
        },
      ],
    },
  });
  const [set] = await fulfillment.listFulfillmentSets(
    { name: "Proposal Delivery" },
    { relations: ["service_zones"] },
  );
  const stock: any = container.resolve(Modules.STOCK_LOCATION),
    link: any = container.resolve(ContainerRegistrationKeys.LINK);
  const [warehouse] = await stock.listStockLocations({
    name: "Synthetic Warehouse",
  });
  try {
    await link.create({
      [Modules.STOCK_LOCATION]: { stock_location_id: warehouse.id },
      [Modules.FULFILLMENT]: {
        fulfillment_provider_id: "weight-shipping_weight",
      },
    });
  } catch (e: any) {
    if (!/already exists|duplicate key|already linked/i.test(e.message))
      throw e;
  }
  let [option] = await fulfillment.listShippingOptions({
    name: "Weight and country delivery",
  });
  if (!option) {
    const { result } = await createShippingOptionsWorkflow(container).run({
      input: [
        {
          name: "Weight and country delivery",
          service_zone_id: set.service_zones[0].id,
          shipping_profile_id: product.shipping_profile.id,
          provider_id: "weight-shipping_weight",
          type: {
            label: "Standard",
            description: "Native local weight tariff",
            code: "weight-standard",
          },
          price_type: "calculated",
          data: { rate_card_id: card.id },
          rules: [
            { attribute: "enabled_in_store", operator: "eq", value: "true" },
            { attribute: "is_return", operator: "eq", value: "false" },
          ],
        },
      ],
    });
    option = result[0];
  }
  if (option.shipping_profile_id !== product.shipping_profile.id)
    await fulfillment.updateShippingOptions(option.id, {
      shipping_profile_id: product.shipping_profile.id,
    });
  if (f.proposition_demo.shipping_option_id) {
    const flat = await fulfillment.retrieveShippingOption(
      f.proposition_demo.shipping_option_id,
    );
    if (flat.shipping_profile_id !== product.shipping_profile.id)
      await fulfillment.updateShippingOptions(flat.id, {
        shipping_profile_id: product.shipping_profile.id,
      });
  }
  f.proposition_demo.weight_shipping_option_id = option.id;
  f.proposition_demo.rate_card_id = card.id;
  f.proposition_demo.rate_version_id = card.active_version_id;
  await writeFile(location, JSON.stringify(f, null, 2) + "\n");
  console.log(
    "Weight demo seeded: main variant1000g, accessory250g, FR/DE12/18/25 EUR; US30/45/60 EUR.",
  );
}
