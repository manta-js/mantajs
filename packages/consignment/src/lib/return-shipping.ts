import { Modules } from "@medusajs/framework/utils";
import { graph, invalidLogistics as invalid } from "./logistics";
const name = "Consignment unsold returns";
// 2.22.1 requires a real shipping option in createReturnFulfillment. This
// return-only option has no geo zones or location/channel link for web checkout.
export async function validateReturnShippingOption(container: any, id: string) {
  const [o] = await graph(
    container,
    "shipping_option",
    ["id", "provider_id", "data", "rules.*"],
    { id },
  );
  if (
    !o ||
    o.provider_id !== "manual_manual" ||
    o.data?.id !== "manual-fulfillment-return" ||
    o.data?.is_return !== true ||
    !o.rules.some(
      (r: any) =>
        r.attribute === "is_return" &&
        r.operator === "eq" &&
        r.value === "true",
    )
  )
    throw invalid("Native return shipping option is unavailable or changed");
  return o;
}
export async function returnShippingOption(container: any) {
  return container.resolve(Modules.LOCKING).execute(
    "consignment:return-shipping-option",
    async () => {
      const f = container.resolve(Modules.FULFILLMENT);
      const existing = await graph(container, "shipping_option", ["id"], {
        name,
      });
      if (existing.length > 1)
        throw invalid(
          "Duplicate native return shipping options require reconciliation",
        );
      if (existing[0])
        return validateReturnShippingOption(container, existing[0].id);
      const [profile] = await graph(container, "shipping_profile", ["id"], {
        type: "default",
      });
      if (!profile)
        throw invalid(
          "Configure a native default shipping profile before preparation",
        );
      let [set] = await graph(
        container,
        "fulfillment_set",
        ["id", "service_zones.id"],
        { name },
      );
      if (!set) set = await f.createFulfillmentSets({ name, type: "shipping" });
      let zone = set.service_zones?.[0];
      if (!zone)
        zone = await f.createServiceZones({ name, fulfillment_set_id: set.id });
      const option = await f.createShippingOptions({
        name,
        provider_id: "manual_manual",
        price_type: "flat",
        shipping_profile_id: profile.id,
        service_zone_id: zone.id,
        type: {
          label: "Unsold return",
          description: "Complete return of consigned goods",
          code: "consignment-unsold-return",
        },
        data: { id: "manual-fulfillment-return", is_return: true },
        rules: [
          { attribute: "is_return", operator: "eq", value: "true" },
          { attribute: "enabled_in_store", operator: "eq", value: "false" },
        ],
      });
      return validateReturnShippingOption(container, option.id);
    },
    { timeout: 30 },
  );
}
