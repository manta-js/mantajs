import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
  transform,
  when,
} from "@medusajs/framework/workflows-sdk";
import {
  ContainerRegistrationKeys,
  MedusaError,
  QueryContext,
} from "@medusajs/framework/utils";
import {
  useRemoteQueryStep,
  calculateShippingOptionsPricesStep,
  getTranslatedShippingOptionsStep,
} from "@medusajs/medusa/core-flows";
import type {
  BigNumberValue,
  CalculatedPriceSet,
  CalculatedShippingOptionPrice,
  ShippingOptionDTO,
  StockLocationDTO,
} from "@medusajs/framework/types";
import { requireCart, fail } from "../lib/context";
import { shippingListPricingHook } from "../lib/commercial-hooks";

export type CompanyShippingInput = {
  company_id: string;
  customer_id: string;
  cart_id: string;
  options?: { id: string; data?: Record<string, unknown> }[];
  additional_data?: Record<string, unknown>;
};
/** Pricing Module flat prices and fulfillment-provider prices retain their
 * respective native shapes, including a missing flat price for list responses. */
export type CompanyPricedShippingOption = ShippingOptionDTO & {
  calculated_price?: CalculatedPriceSet | CalculatedShippingOptionPrice | null;
  amount?: BigNumberValue | null;
  is_tax_inclusive: boolean;
  stock_location: Pick<StockLocationDTO, "id" | "name" | "address">;
};

const optionFields = [
  "id",
  "name",
  "price_type",
  "service_zone_id",
  "service_zone.fulfillment_set_id",
  "service_zone.fulfillment_set.type",
  "shipping_profile_id",
  "provider_id",
  "data",
  "type.*",
  "provider.id",
  "provider.is_enabled",
  "rules.*",
];
const pricedOptionFields = [
  ...optionFields,
  "calculated_price.*",
  "prices.*",
  "prices.price_rules.*",
];

function invalid(message: string): never {
  throw new MedusaError(MedusaError.Types.INVALID_DATA, message);
}

// Own the context assembly: native WithPricing overwrites the Customer returned
// by its hook. All queries and provider calculations here share the same copy.
type ResolutionInput = Omit<
  CompanyShippingInput,
  "company_id" | "customer_id"
> & { company_id?: string; customer_id?: string; allow_unavailable?: boolean };
const b2bPrepareCompanyShippingStep = createStep(
  "b2b-prepare-company-shipping",
  async (input: ResolutionInput, { container }) => {
    if (input.company_id && input.customer_id)
      await requireCart(
        container,
        input.company_id,
        input.cart_id,
        input.customer_id,
      );
    const query = container.resolve(ContainerRegistrationKeys.QUERY);
    const { data: carts } = await query.graph(
      {
        entity: "cart",
        filters: { id: input.cart_id },
        fields: [
          "id",
          "currency_code",
          "region_id",
          "sales_channel_id",
          "locale",
          "customer_id",
          "email",
          "metadata",
          "completed_at",
          "quantity",
          "subtotal",
          "discount_total",
          "shipping_total",
          "tax_total",
          "region.*",
          "item_total",
          "total",
          "customer.*",
          "customer.groups.*",
          "shipping_address.*",
          "billing_address.*",
          "items.*",
          "items.variant.*",
          "items.variant.product.id",
          "items.variant.product.shipping_profile.id",
          "items.product.*",
          "items.product.categories.id",
          "items.product.tags.id",
          "shipping_methods.*",
          "shipping_methods.shipping_option.shipping_profile_id",
        ],
      },
      { throwIfKeyNotFound: true },
    );
    const cart = carts[0] as any;
    if (!cart.sales_channel_id || !cart.region_id || !cart.currency_code)
      invalid("Cart requires a sales channel, region and currency");
    const hook = await shippingListPricingHook({ cart }, { container });
    if (
      hook.output.commerce_type !== "b2b" ||
      (input.company_id && hook.output.company_id !== input.company_id)
    )
      fail("Company cart attribution is required");
    const context = { ...cart, ...hook.output };
    const { data: channels } = await query.graph({
      entity: "sales_channels",
      filters: { id: cart.sales_channel_id },
      fields: [
        "stock_locations.id",
        "stock_locations.name",
        "stock_locations.address.*",
        "stock_locations.fulfillment_sets.id",
      ],
    });
    const locations: Record<string, any> = {};
    for (const stock of (channels[0] as any)?.stock_locations ?? []) {
      const { fulfillment_sets, ...location } = stock;
      for (const set of fulfillment_sets ?? []) locations[set.id] = location;
    }
    const ids = input.options?.map((o) => o.id);
    if (ids && new Set(ids).size !== ids.length)
      invalid("Duplicate shipping options");
    const selection = {
      context: QueryContext({ is_return: "false", enabled_in_store: "true" }),
      filters: {
        id: ids?.length ? ids : undefined,
        fulfillment_set_id: Object.keys(locations),
        address: {
          country_code: cart.shipping_address?.country_code,
          province_code: cart.shipping_address?.province,
          city: cart.shipping_address?.city,
          postal_expression: cart.shipping_address?.postal_code,
        },
      },
    };
    // Avoid an empty-set query becoming an unscoped lookup in custom query adapters.
    const options =
      Object.keys(locations).length &&
      !(input.allow_unavailable && input.options?.length === 0)
        ? ((
            await query.graph({
              entity: "shipping_options",
              fields: optionFields,
              ...selection,
            })
          ).data as any[])
        : [];
    if (
      !input.allow_unavailable &&
      ids?.some((id) => !options.some((o) => o.id === id))
    )
      invalid("Shipping option not available for this company cart");
    const calculated = options.filter((o) => o.price_type === "calculated");
    return new StepResponse({
      cart,
      context,
      locations,
      calculated,
      flatQuery: {
        ...selection,
        id: options.filter((o) => o.price_type === "flat").map((o) => o.id),
        calculated_price: { context },
      },
      calculations: calculated.map((o) => ({
        id: o.id,
        provider_id: o.provider_id,
        optionData: o.data,
        data: input.options?.find((i) => i.id === o.id)?.data ?? {},
        context: {
          ...context,
          items: (cart.items ?? []).filter(
            (item: any) =>
              o.shipping_profile_id &&
              item.variant?.product?.shipping_profile?.id ===
                o.shipping_profile_id,
          ),
          from_location: locations[o.service_zone.fulfillment_set_id],
        },
      })),
    });
  },
);

const b2bResolveCompanyShippingOptionsWorkflow = createWorkflow(
  "b2b-resolve-company-shipping-options",
  (input: ResolutionInput) => {
    const prepared = b2bPrepareCompanyShippingStep(input);
    const flat = when(
      "b2b-company-shipping-has-flat-options",
      { prepared },
      ({ prepared }) => prepared.flatQuery.id.length > 0,
    ).then(() =>
      useRemoteQueryStep({
        entry_point: "shipping_options",
        fields: pricedOptionFields,
        variables: prepared.flatQuery,
      }),
    );
    const prices = calculateShippingOptionsPricesStep(prepared.calculations);
    const options = transform(
      { prepared, flat, prices },
      ({ prepared, flat, prices }): CompanyPricedShippingOption[] =>
        [
          // Query adapters must honor id: []; filtering also prevents exposing a calculated
          // option's unrelated Pricing Module row when there are no flat options.
          ...(flat ?? []).filter((o: any) =>
            prepared.flatQuery.id.includes(o.id),
          ),
          ...prepared.calculated.map((o: any, i: number) => ({
            ...o,
            calculated_price: prices[i],
          })),
        ].map((o: any) => ({
          ...o,
          amount: o.calculated_price?.calculated_amount,
          is_tax_inclusive:
            !!o.calculated_price?.is_calculated_price_tax_inclusive,
          stock_location: prepared.locations[o.service_zone.fulfillment_set_id],
        })),
    );
    const translated = getTranslatedShippingOptionsStep({
      shippingOptions: options,
      locale: prepared.cart.locale,
    });
    // The translation step declares ShippingOptionDTO[], although it only updates
    // localized fields. Merge by ID to preserve the explicitly typed price fields.
    const translatedWithPrices = transform(
      { options, translated },
      ({ options, translated }): CompanyPricedShippingOption[] =>
        options.map((option) => ({
          ...option,
          ...translated.find((item) => item.id === option.id),
        })),
    );
    return new WorkflowResponse({
      options: translatedWithPrices,
      cart: prepared.cart,
      context: prepared.context,
    });
  },
);

const b2bListCompanyShippingOptionsWorkflow = createWorkflow(
  "b2b-list-company-shipping-options",
  (input: CompanyShippingInput) => {
    const resolved = b2bResolveCompanyShippingOptionsWorkflow.runAsStep({
      input,
    });
    return new WorkflowResponse(resolved.options);
  },
);

const b2bCalculateCompanyShippingOptionWorkflow = createWorkflow(
  "b2b-calculate-company-shipping-option",
  (
    input: Omit<CompanyShippingInput, "options"> & {
      option_id: string;
      data?: Record<string, unknown>;
    },
  ) => {
    const options = b2bListCompanyShippingOptionsWorkflow.runAsStep({
      input: transform({ input }, ({ input }) => ({
        ...input,
        options: [{ id: input.option_id, data: input.data }],
      })),
    });
    return new WorkflowResponse(
      transform({ options }, ({ options }) => options[0]),
    );
  },
);

export {
  b2bResolveCompanyShippingOptionsWorkflow as resolveCompanyShippingOptionsWorkflow,
  b2bListCompanyShippingOptionsWorkflow as listCompanyShippingOptionsWorkflow,
  b2bCalculateCompanyShippingOptionWorkflow as calculateCompanyShippingOptionWorkflow,
};
