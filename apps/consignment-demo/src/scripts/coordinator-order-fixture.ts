// Owned native Order fixture for stock-writer coordination checks; no plugin sales feature.
import type { ExecArgs } from "@medusajs/framework/types";
import { Modules, ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
export default async function main({ container }: ExecArgs) {
  const episode = path.resolve(process.env.CONSIGNMENT_ARTIFACT_ROOT!);
  const input = JSON.parse(
    await readFile(
      path.join(episode, ".private/coordinator-order-input.json"),
      "utf8",
    ),
  );
  if (input.mode === "cleanup") {
    const fulfillment = container.resolve(Modules.FULFILLMENT);
    const query = container.resolve(ContainerRegistrationKeys.QUERY);
    const { data: sets } = await query.graph({
      entity: "fulfillment_set",
      fields: ["id", "name"],
      filters: { name: { $like: "coordinator-%" } },
    });
    for (const set of sets) {
      assert.ok(set.name.startsWith("coordinator-"));
      const { data: zones } = await query.graph({
        entity: "service_zone",
        fields: ["id"],
        filters: { fulfillment_set_id: set.id },
      });
      for (const zone of zones) {
        const { data: options } = await query.graph({
          entity: "shipping_option",
          fields: ["id"],
          filters: { service_zone_id: zone.id },
        });
        for (const option of options)
          await fulfillment.deleteShippingOptions(option.id);
        await fulfillment.deleteServiceZones(zone.id);
      }
      await fulfillment.deleteFulfillmentSets(set.id);
    }
    const orders = container.resolve(Modules.ORDER);
    const { data: owned } = await query.graph({
      entity: "order",
      fields: ["id", "items.title"],
      filters: { email: "owned-coordinator@example.test" },
    });
    for (const order of owned) {
      assert.ok(
        order.items?.every(
          (item) => item?.title === "Owned coordinator native order",
        ),
      );
      await orders.softDeleteOrders([order.id]);
    }
    console.log(
      "PASS owned native Order fixtures and fulfillment prerequisites cleaned",
    );
    return;
  }
  const {
    data: [location],
  } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "stock_location",
      fields: ["id", "name"],
      filters: { id: input.source_id },
    });
  assert.ok(location?.name.startsWith("coordinator-"));
  const fulfillment = container.resolve(Modules.FULFILLMENT),
    orders = container.resolve(Modules.ORDER),
    inventory = container.resolve(Modules.INVENTORY);
  const [profile] = await fulfillment.listShippingProfiles({ type: "default" });
  assert.ok(profile);
  const set = await fulfillment.createFulfillmentSets({
    name: location.name,
    type: "shipping",
  });
  const zone = await fulfillment.createServiceZones({
    name: location.name,
    fulfillment_set_id: set.id,
  });
  const option = await fulfillment.createShippingOptions({
    name: location.name,
    price_type: "flat",
    service_zone_id: zone.id,
    shipping_profile_id: profile.id,
    provider_id: "manual_manual",
    type: {
      label: "Owned coordinator",
      description: "Disposable native test",
      code: "coordinator",
    },
    data: {},
  });
  const order = await orders.createOrders({
    currency_code: "eur",
    email: "owned-coordinator@example.test",
    items: [
      {
        title: "Owned coordinator native order",
        variant_id: input.variant_id,
        quantity: 5,
        unit_price: 1,
        requires_shipping: false,
      },
    ],
    shipping_methods: [
      { name: "Owned native manual", amount: 0, shipping_option_id: option.id },
    ],
    shipping_address: { address_1: "1 Synthetic Lane", country_code: "fr" },
  });
  const reservation = await inventory.createReservationItems({
    inventory_item_id: input.item_id,
    location_id: location.id,
    line_item_id: order.items![0].id,
    quantity: 5,
    allow_backorder: false,
  });
  await writeFile(
    path.join(episode, ".private/coordinator-order-output.json"),
    JSON.stringify({
      order_id: order.id,
      line_id: order.items![0].id,
      reservation_id: reservation.id,
      option_id: option.id,
      zone_id: zone.id,
      set_id: set.id,
    }),
    { mode: 0o600 },
  );
  console.log("PASS owned native order and reservation fixture");
}
