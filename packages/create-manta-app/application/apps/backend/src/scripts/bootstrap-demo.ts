import type { ExecArgs } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { nativeDemoChannel } from "../lib/demo-initialization";
import { seedInfrastructure } from "../migration-scripts/initial-data-seed";

/** Explicit late opt-in after the native loader has created its default Store.
 * Only the verified fresh native skeleton is branded after infrastructure seed;
 * existing regions/shops are preserved, currencies and API keys are unchanged.
 */
export default async function bootstrapDemo({ container }: ExecArgs) {
  if (process.env.STARTER_DEMO_SEED !== "1" || process.env.NODE_ENV === "production") {
    throw new Error("Demo bootstrap must be explicitly enabled outside production");
  }
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER);
  const query = container.resolve(ContainerRegistrationKeys.QUERY);
  async function rows(entity: string, fields: string[]) {
    const { data } = await query.graph({ entity, fields, pagination: { take: 2 } });
    if (!Array.isArray(data)) throw new Error(`Cannot verify ${entity}; demo bootstrap refused`);
    return data;
  }
  const regions = await rows("region", ["id"]);
  const products = await rows("product", ["id"]);
  if (regions.length) {
    logger.info("Skipping demo bootstrap: existing Region data preserved; no infrastructure was changed.");
    return;
  }
  if (products.length) throw new Error("Demo bootstrap refused: existing products without a Region; reconcile partial initialization explicitly");
  const stores = await rows("store", ["id", "name", "default_sales_channel_id", "default_region_id", "default_location_id", "metadata", "supported_currencies.currency_code", "supported_currencies.is_default", "supported_locales.locale_code"]);
  const channel = nativeDemoChannel({
    stores,
    channels: await rows("sales_channel", ["id", "name", "description", "is_disabled", "metadata"]),
    keys: await rows("api_key", ["id", "title", "type", "created_by", "revoked_at", "revoked_by", "sales_channels.id"]),
    locations: await rows("stock_location", ["id"]),
    taxRegions: await rows("tax_region", ["id"]),
    fulfillmentSets: await rows("fulfillment_set", ["id"]),
    profiles: await rows("shipping_profile", ["id", "name", "type", "metadata"]),
    shippingOptions: await rows("shipping_option", ["id"]),
  });
  await seedInfrastructure(container, channel, { id: stores[0].id });
}
