import type {
  MedusaContainer,
  CreatePriceListWorkflowInputDTO,
} from "@medusajs/framework/types";
import {
  ContainerRegistrationKeys,
  Modules,
  remoteQueryObjectFromString,
} from "@medusajs/framework/utils";
import {
  createPriceListsWorkflow,
  createShippingOptionsWorkflow,
} from "@medusajs/medusa/core-flows";

/** Invoke once after the base qualification SEED on its disposable fresh DB.
 * Persist the returned fixture to the same .demo.json file; no globals patched.
 * Set AUTONOMOUS_CALCULATED_PROVIDER=1 only if autonomous-provider.ts is configured.
 */
export async function seedAutonomousRegression(
  container: MedusaContainer,
  fixture: any,
) {
  const database = new URL(process.env.DATABASE_URL!);
  if (
    !["127.0.0.1", "localhost"].includes(database.hostname) ||
    !["/medusa_b2b_demo", "/medusa_b2b_core_demo"].includes(database.pathname)
  )
    throw new Error(
      "Autonomous seed requires the explicit synthetic qualification database",
    );
  if (fixture.autonomous)
    throw new Error("Autonomous fixture already seeded; use a fresh database");
  const customers: any = container.resolve(Modules.CUSTOMER);
  const query = container.resolve(ContainerRegistrationKeys.QUERY);
  const vipPassword = "AutonomousVip!2026";
  const vip = await customers.createCustomers({
    email: "autonomous-vip@example.test",
    first_name: "Autonomous",
    last_name: "VIP",
    has_account: true,
  });
  const auth: any = container.resolve(Modules.AUTH);
  const identity = await auth.register("emailpass", {
    body: { email: vip.email, password: vipPassword },
  });
  if (!identity.success || !identity.authIdentity)
    throw new Error("Synthetic VIP identity failed");
  await auth.updateAuthIdentities({
    id: identity.authIdentity.id,
    app_metadata: { customer_id: vip.id },
  });
  const core: any = container.resolve("b2b_core");
  await core.createBuyers({
    company_id: fixture.company_ids.A,
    customer_id: vip.id,
    active: true,
  });
  const group = await customers.createCustomerGroups({
    name: "Autonomous Personal VIP",
  });
  await customers.addCustomerToGroup({
    customer_id: vip.id,
    customer_group_id: group.id,
  });
  // Medusa2.23.1 workflow DTO omits the public Pricing Module's type field,
  // although createPriceListsStep forwards it unchanged to that module.
  const personalList: CreatePriceListWorkflowInputDTO & { type: "override" } = {
    title: "Autonomous Personal VIP 50",
    description: "Synthetic concurrent personal audience",
    status: "active",
    type: "override",
    // Deliberately legacy/global: the Company Customer copy, rather than a B2C
    // commerce_type restriction, must prevent this personal audience matching.
    rules: { "customer.groups.id": [group.id] },
    prices: [
      { variant_id: fixture.variant_id, currency_code: "eur", amount: 50 },
    ],
  };
  const { result: lists } = await createPriceListsWorkflow(container).run({
    input: { price_lists_data: [personalList] },
  });
  const { data: options } = await query.graph({
    entity: "shipping_option",
    filters: { id: fixture.shipping_option_id },
    fields: [
      "id",
      "service_zone_id",
      "shipping_profile_id",
      "provider_id",
      "service_zone.fulfillment_set.location.id",
    ],
  });
  const original: any = options[0];
  if (!original) throw new Error("Base shipping fixture required");
  const common = {
    service_zone_id: original.service_zone_id,
    shipping_profile_id: original.shipping_profile_id,
    rules: [
      { attribute: "enabled_in_store", value: "true", operator: "eq" as const },
      { attribute: "is_return", value: "false", operator: "eq" as const },
    ],
  };
  const { result: flat } = await createShippingOptionsWorkflow(container).run({
    input: [
      {
        ...common,
        name: "Autonomous competing flat audiences",
        provider_id: "manual_manual",
        price_type: "flat",
        type: {
          label: "Autonomous Flat",
          description: "Company10, PersonalVIP1, base20",
          code: "autonomous-flat",
        },
        prices: [{ currency_code: "eur", amount: 20 }],
      },
    ],
  });
  const flatLinks = await container.resolve(
    ContainerRegistrationKeys.REMOTE_QUERY,
  )(
    remoteQueryObjectFromString({
      entryPoint: "shipping_option_price_set",
      variables: { filters: { shipping_option_id: [flat[0].id] } },
      fields: ["shipping_option_id", "price_set_id"],
    }),
  );
  const flatPriceSet = flatLinks[0]?.price_set_id;
  if (!flatPriceSet) throw new Error("Native shipping price-set link required");
  const pricing: any = container.resolve(Modules.PRICING);
  await pricing.createPriceLists([
    {
      title: "Autonomous Company shipping10",
      description: "Synthetic Company flat audience",
      status: "active",
      type: "override",
      rules: { company_id: [fixture.company_ids.A] },
      prices: [
        { price_set_id: flatPriceSet, currency_code: "eur", amount: 10 },
      ],
    },
    {
      title: "Autonomous Personal VIP shipping1",
      description: "Synthetic personal flat audience",
      status: "active",
      type: "override",
      rules: { "customer.groups.id": [group.id] },
      prices: [{ price_set_id: flatPriceSet, currency_code: "eur", amount: 1 }],
    },
  ]);
  const fulfillment: any = container.resolve(Modules.FULFILLMENT);
  const outsideSet = await fulfillment.createFulfillmentSets({
    name: "Autonomous outside France",
    type: "shipping",
    service_zones: [
      {
        name: "Germany only",
        geo_zones: [{ type: "country", country_code: "de" }],
      },
    ],
  });
  await container.resolve(ContainerRegistrationKeys.LINK).create({
    [Modules.STOCK_LOCATION]: {
      stock_location_id: original.service_zone.fulfillment_set.location.id,
    },
    [Modules.FULFILLMENT]: { fulfillment_set_id: outsideSet.id },
  });
  const { result: outside } = await createShippingOptionsWorkflow(
    container,
  ).run({
    input: [
      {
        ...common,
        name: "Autonomous outside cart geography",
        service_zone_id: outsideSet.service_zones[0].id,
        provider_id: "manual_manual",
        price_type: "flat",
        type: {
          label: "Germany",
          description: "Must not match the France cart",
          code: "autonomous-away",
        },
        prices: [{ currency_code: "eur", amount: 2 }],
      },
    ],
  });
  let calculatedId: string | null = null;
  if (process.env.AUTONOMOUS_CALCULATED_PROVIDER === "1") {
    const locationId = original.service_zone?.fulfillment_set?.location?.id;
    if (!locationId)
      throw new Error(
        "Shipping fulfillment-set location required for provider link",
      );
    const link: any = container.resolve(ContainerRegistrationKeys.LINK);
    await link.create({
      [Modules.STOCK_LOCATION]: { stock_location_id: locationId },
      [Modules.FULFILLMENT]: {
        fulfillment_provider_id: "autonomous-proof_autonomous",
      },
    });
    const { result: calculated } = await createShippingOptionsWorkflow(
      container,
    ).run({
      input: [
        {
          ...common,
          name: "Autonomous context proof calculated",
          provider_id: "autonomous-proof_autonomous",
          price_type: "calculated",
          type: {
            label: "Autonomous Calculated",
            description: "Checks Company context at provider",
            code: "autonomous-calculated",
          },
          data: {
            id: "autonomous-proof",
            expected_company_id: fixture.company_ids.A,
            expected_profile_id: common.shipping_profile_id,
          },
        },
      ],
    });
    calculatedId = calculated[0].id;
  }
  fixture.autonomous = {
    vip: { email: vip.email, password: vipPassword },
    customer_id: vip.id,
    personal_group_id: group.id,
    personal_price_list_id: lists[0].id,
    flat_option_id: flat[0].id,
    outside_option_id: outside[0].id,
    calculated_option_id: calculatedId,
    personal_unit_price: 50,
    company_unit_price: 80,
    flat_company_amount: 10,
    calculated_company_amount: 37,
  };
  return fixture;
}
