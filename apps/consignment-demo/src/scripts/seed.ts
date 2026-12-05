import type { ExecArgs } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import {
  createProductsWorkflow,
  createRegionsWorkflow,
  createSalesChannelsWorkflow,
  createStockLocationsWorkflow,
  linkSalesChannelsToStockLocationWorkflow,
  updateStoresWorkflow,
  createInventoryLevelsWorkflow,
  deleteSalesChannelsWorkflow,
} from "@medusajs/medusa/core-flows";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import verify from "./verify";

export const episode = path.resolve(process.env.CONSIGNMENT_ARTIFACT_ROOT!);
export function guard() {
  const db = new URL(process.env.DATABASE_URL!);
  if (
    !["127.0.0.1", "localhost"].includes(db.hostname) ||
    db.pathname !== "/medusa_b2b_consignment_import"
  )
    throw new Error(
      "Only the target-owned isolated Consignment database may be seeded or verified",
    );
}
export default async function seed({ container }: ExecArgs) {
  guard();
  const query = container.resolve(ContainerRegistrationKeys.QUERY);
  const channelService: any = container.resolve(Modules.SALES_CHANNEL);
  let [channel] = await channelService.listSalesChannels({
    name: "Web Sales Channel",
  });
  if (!channel) {
    const { result } = await createSalesChannelsWorkflow(container).run({
      input: { salesChannelsData: [{ name: "Web Sales Channel" }] },
    });
    channel = result[0];
  }
  const stores: any = container.resolve(Modules.STORE);
  const [store] = await stores.listStores(
    {},
    { relations: ["supported_currencies"] },
  );
  // Avoid rewriting store configuration on an already complete seed.
  if (
    store.default_sales_channel_id !== channel.id ||
    !store.supported_currencies?.some(
      (c: any) => c.currency_code === "eur" && c.is_default,
    )
  ) {
    await updateStoresWorkflow(container).run({
      input: {
        selector: { id: store.id },
        update: {
          name: "Runner Supply",
          supported_currencies: [{ currency_code: "eur", is_default: true }],
          default_sales_channel_id: channel.id,
        },
      },
    });
  }
  // Medusa's fresh-store bootstrap creates an unused Default Sales Channel.
  // Keep the requested sole Web channel; never remove a channel carrying data.
  const defaults = await channelService.listSalesChannels({
    name: "Default Sales Channel",
  });
  for (const unused of defaults) {
    if (unused.id === channel.id) continue;
    const { data } = await query.graph({
      entity: "sales_channel",
      fields: ["id", "products.id", "stock_locations.id"],
      filters: { id: unused.id },
    });
    if ((data[0] as any).products?.length || data[0].stock_locations?.length)
      throw new Error("Refusing to remove a populated default channel");
    await deleteSalesChannelsWorkflow(container).run({
      input: { ids: [unused.id] },
    });
  }
  const regions: any = container.resolve(Modules.REGION);
  let [region] = await regions.listRegions({ name: "Synthetic EU" });
  if (!region) {
    const { result } = await createRegionsWorkflow(container).run({
      input: {
        regions: [
          {
            name: "Synthetic EU",
            currency_code: "eur",
            countries: ["fr"],
            payment_providers: ["pp_system_default"],
          },
        ],
      },
    });
    region = result[0];
  }
  const tax: any = container.resolve(Modules.TAX);
  let [taxRegion] = await tax.listTaxRegions({ country_code: "fr" });
  if (!taxRegion)
    taxRegion = await tax.createTaxRegions({
      country_code: "fr",
      provider_id: "tp_system",
    });
  const rates = await tax.listTaxRates({ tax_region_id: taxRegion.id });
  if (!rates.some((r: any) => r.is_default))
    await tax.createTaxRates({
      tax_region_id: taxRegion.id,
      name: "Synthetic zero tax",
      code: "SYNTHETIC-ZERO",
      rate: 0,
      is_default: true,
    });
  const stocks: any = container.resolve(Modules.STOCK_LOCATION);
  const locations: any[] = [];
  for (const [index, name] of [
    "Warehouse North",
    "Warehouse South",
    "Atlas Centre",
    "Atlas Nord",
  ].entries()) {
    let [location] = await stocks.listStockLocations({ name });
    if (!location) {
      const { result } = await createStockLocationsWorkflow(container).run({
        input: {
          locations: [
            {
              name,
              address: {
                address_1: `${index + 1} Fictional Warehouse Lane`,
                city: "Exampleville",
                postal_code: "00000",
                country_code: "fr",
              },
            },
          ],
        },
      });
      location = result[0];
    }
    locations.push(location);
    if (index < 2) {
      const { data } = await query.graph({
        entity: "stock_location",
        fields: ["id", "sales_channels.id"],
        filters: { id: location.id },
      });
      if (!data[0].sales_channels?.some((c: any) => c.id === channel.id))
        await linkSalesChannelsToStockLocationWorkflow(container).run({
          input: { id: location.id, add: [channel.id] },
        });
    }
  }
  if (store.default_location_id !== locations[0].id)
    await updateStoresWorkflow(container).run({
      input: {
        selector: { id: store.id },
        update: { default_location_id: locations[0].id },
      },
    });
  const fulfillment: any = container.resolve(Modules.FULFILLMENT);
  let [profile] = await fulfillment.listShippingProfiles({ type: "default" });
  if (!profile)
    profile = await fulfillment.createShippingProfiles({
      name: "Default Shipping Profile",
      type: "default",
    });
  let { data: products } = await query.graph({
    entity: "product",
    fields: ["id", "variants.id"],
    filters: { handle: "basket-runner" },
  });
  if (!products.length) {
    const { result } = await createProductsWorkflow(container).run({
      input: {
        products: [
          {
            title: "Basket Runner",
            handle: "basket-runner",
            status: "published",
            shipping_profile_id: profile.id,
            sales_channels: [{ id: channel.id }],
            options: [{ title: "Size", values: ["42"] }],
            variants: [
              {
                title: "Basket Runner 42",
                sku: "BASKET-RUNNER-42",
                manage_inventory: true,
                options: { Size: "42" },
                prices: [{ amount: 80, currency_code: "eur" }],
              },
            ],
          },
        ],
      },
    });
    products = result as any;
  }
  const product = products[0];
  const variant = product.variants![0];
  const { data: variants } = await query.graph({
    entity: "product_variant",
    fields: ["id", "inventory_items.inventory_item_id"],
    filters: { id: variant.id },
  });
  const items = variants[0].inventory_items!;
  if (items.length !== 1)
    throw new Error("Expected exactly one native inventory item");
  const inventoryId = items[0]?.inventory_item_id;
  if (!inventoryId) throw new Error("Missing native inventory item ID");
  const inventory: any = container.resolve(Modules.INVENTORY);
  const levels = await inventory.listInventoryLevels({
    inventory_item_id: inventoryId,
  });
  const quantities = [100, 20, 0, 0];
  for (const [index, location] of locations.entries()) {
    const existing = levels.find((l: any) => l.location_id === location.id);
    if (existing && Number(existing.stocked_quantity) !== quantities[index])
      throw new Error(
        `Existing quantity drift at ${location.name}; refusing to overwrite`,
      );
    if (!existing)
      await createInventoryLevelsWorkflow(container).run({
        input: {
          inventory_levels: [
            {
              inventory_item_id: inventoryId,
              location_id: location.id,
              stocked_quantity: quantities[index],
            },
          ],
        },
      });
  }
  const core: any = container.resolve("b2b_core");
  let [company] = await core.listCompanies({ slug: "atlas-synthetic" });
  if (!company)
    company = await core.createCompanies({
      name: "Atlas Synthetic",
      slug: "atlas-synthetic",
      currency_code: "eur",
      status: "active",
    });
  const { attachStoreWorkflow } = await import("@b2b/consignment/workflows");
  for (const location of locations.slice(2)) {
    await attachStoreWorkflow(container).run({
      input: { company_id: company.id, stock_location_id: location.id },
    });
  }
  const credentials = JSON.parse(
    await readFile(path.join(episode, ".private/credentials.json"), "utf8"),
  );
  const users: any = container.resolve(Modules.USER);
  let [admin] = await users.listUsers({ email: credentials.email });
  if (!admin)
    admin = await users.createUsers({
      email: credentials.email,
      first_name: "Synthetic",
      last_name: "Admin",
    });
  const auth: any = container.resolve(Modules.AUTH);
  const authenticated = await auth.authenticate("emailpass", {
    body: { email: credentials.email, password: credentials.password },
  });
  if (!authenticated.success) {
    const registered = await auth.register("emailpass", {
      body: { email: credentials.email, password: credentials.password },
    });
    if (!registered.success || !registered.authIdentity)
      throw new Error("Cannot register synthetic Admin");
    await auth.updateAuthIdentities({
      id: registered.authIdentity.id,
      app_metadata: { user_id: admin.id },
    });
  }
  await writeFile(
    path.join(process.cwd(), ".fixture.json"),
    JSON.stringify(
      {
        product_id: product.id,
        variant_id: variant.id,
        inventory_item_id: inventoryId,
        sales_channel_id: channel.id,
        region_id: region.id,
        admin_id: admin.id,
        locations: Object.fromEntries(
          locations.map((l, i) => [
            l.name,
            { id: l.id, quantity: quantities[i] },
          ]),
        ),
      },
      null,
      2,
    ) + "\n",
    { mode: 0o600 },
  );
  await verify({ container } as ExecArgs);
  console.log(
    "Native synthetic seed verified; one synthetic Company and two consignment stores.",
  );
}
