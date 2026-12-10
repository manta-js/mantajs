type DemoReads = {
  stores: () => Promise<readonly unknown[]>;
  regions: () => Promise<readonly unknown[]>;
};

/** Initialization is explicit and empty-database only. This is not a resumable
 * seed: existing Store/Region data is preserved, including partial setup.
 */
export async function shouldInitializeDemo(
  environment: Readonly<Record<string, string | undefined>>,
  reads: DemoReads,
  log: (message: string) => void
): Promise<boolean> {
  if (environment.NODE_ENV === "production") {
    log("Skipping demo initialization: production is never seeded.");
    return false;
  }
  if (environment.STARTER_DEMO_SEED !== "1") {
    log("Skipping demo initialization: STARTER_DEMO_SEED=1 was not explicitly set.");
    return false;
  }
  const stores = await reads.stores();
  if (!Array.isArray(stores)) throw new Error("Cannot verify empty Store data; demo initialization refused");
  if (stores.length) {
    log("Skipping demo initialization: existing Store data was preserved. Reconcile partial initialization explicitly; do not reseed it.");
    return false;
  }
  const regions = await reads.regions();
  if (!Array.isArray(regions)) throw new Error("Cannot verify empty Region data; demo initialization refused");
  if (regions.length) {
    log("Skipping demo initialization: existing Region data was preserved. Reconcile partial initialization explicitly; do not reseed it.");
    return false;
  }
  return true;
}


type NativeDefaultSnapshot = Record<
  "stores" | "channels" | "keys" | "locations" | "taxRegions" | "fulfillmentSets" | "profiles" | "shippingOptions",
  Record<string, any>[]
>;

/** Fail closed before extending an otherwise empty native installation.
 * Names alone are insufficient: defaults, currency and channel links must match.
 * This deliberately refuses recovery from interrupted/custom initialization.
 */
export function nativeDemoChannel(snapshot: NativeDefaultSnapshot): { id: string } {
  const refuse = () => { throw new Error("Demo bootstrap refused: native defaults are ambiguous, customized or partially initialized; reconcile explicitly"); };
  for (const rows of Object.values(snapshot)) {
    if (!Array.isArray(rows) || rows.some(row => !row || typeof row !== "object")) refuse();
  }
  const { stores, channels, keys, locations, taxRegions, fulfillmentSets, profiles, shippingOptions } = snapshot;
  if (stores.length !== 1 || channels.length !== 1 || keys.length !== 1 || locations.length || taxRegions.length || fulfillmentSets.length || shippingOptions.length || profiles.length !== 1) refuse();
  const store = stores[0], channel = channels[0], key = keys[0];
  const emptyMetadata = (value: unknown) => value == null || (typeof value === "object" && !Array.isArray(value) && Object.keys(value).length === 0);
  if (profiles[0].name !== "Default Shipping Profile" || profiles[0].type !== "default" || !emptyMetadata(profiles[0].metadata)) refuse();
  if (typeof channel.id !== "string" || !channel.id || channel.name !== "Default Sales Channel" || channel.description !== "Created by Medusa" || channel.is_disabled !== false || !emptyMetadata(channel.metadata)) refuse();
  if (typeof store.id !== "string" || !store.id || store.name !== "Medusa Store" || store.default_sales_channel_id !== channel.id || store.default_region_id != null || store.default_location_id != null || !emptyMetadata(store.metadata)) refuse();
  if (!Array.isArray(store.supported_currencies) || store.supported_currencies.length !== 1 || store.supported_currencies[0]?.currency_code !== "eur" || store.supported_currencies[0]?.is_default !== true) refuse();
  if (!Array.isArray(store.supported_locales) || store.supported_locales.length) refuse();
  if (typeof key.id !== "string" || !key.id || key.type !== "publishable" || key.title !== "Default Publishable API Key" || key.created_by !== "" || key.revoked_at != null || key.revoked_by != null || !Array.isArray(key.sales_channels) || key.sales_channels.length !== 1 || key.sales_channels[0]?.id !== channel.id) refuse();
  return { id: channel.id };
}
