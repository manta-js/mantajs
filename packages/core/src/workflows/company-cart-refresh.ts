import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
  transform,
  when,
} from "@medusajs/framework/workflows-sdk";
import {
  MedusaError,
  MathBN,
  PriceListType,
  PromotionActions,
  filterObjectByKeys,
} from "@medusajs/framework/utils";
import {
  acquireLockStep,
  releaseLockStep,
  getVariantPriceSetsStep,
  useQueryGraphStep,
  updateLineItemsStep,
  updateTaxLinesWorkflow,
  upsertTaxLinesWorkflow,
  updateCartItemsTranslationsStep,
  refreshPaymentCollectionForCartWorkflow,
} from "@medusajs/medusa/core-flows";
import type { CalculatedPriceSet } from "@medusajs/framework/types";
import { cartPricingHook } from "../lib/commercial-hooks";
import {
  guardCompanyCartRefreshStep,
  readCompanyCartRefreshStep,
  type CompanyCartRefreshIdentity,
} from "./company-cart-refresh-context";
import { updateCompanyCartPromotionsWorkflow } from "./company-cart-promotions";

export type RefreshCompanyCartInput = CompanyCartRefreshIdentity & {
  force_refresh?: boolean;
  force_tax_calculation?: boolean;
  items?: any[];
  shipping_methods?: any[];
  promo_codes?: string[];
  additional_data?: Record<string, unknown>;
  locale?: string;
};
const b2bCompanyRefreshPricingContextStep = createStep(
  "b2b-company-refresh-pricing-context",
  async (
    input: { cart: any; additional_data?: Record<string, unknown> },
    { container },
  ) =>
    new StepResponse(
      (await cartPricingHook({ cart: input.cart }, { container })).output,
    ),
);

/** Only prices change in a forced refresh. Existing custom/non-variant prices,
 * descriptions and quantities are preserved, with native sale compare-at rules. */
const b2bRepriceCompanyCartLinesWorkflow = createWorkflow(
  "b2b-reprice-company-cart-lines",
  (input: { cart: any; additional_data?: Record<string, unknown> }) => {
    const context = b2bCompanyRefreshPricingContextStep(input);
    const variants = useQueryGraphStep({
      entity: "variants",
      fields: ["id", "product.status"],
      filters: {
        id: transform({ input }, ({ input }) =>
          Array.from(
            new Set<string>(
              (input.cart.items ?? [])
                .map((i: any) => i.variant_id)
                .filter(Boolean),
            ),
          ),
        ),
      },
    });
    const prices = getVariantPriceSetsStep({
      data: transform({ input, context }, ({ input, context }) =>
        (input.cart.items ?? [])
          .filter((i: any) => i.variant_id)
          .map((i: any) => ({
            id: i.id,
            variantId: i.variant_id,
            context: {
              ...filterObjectByKeys(input.cart, [
                "id",
                "sales_channel_id",
                "currency_code",
                "region_id",
                "region",
                "shipping_address.city",
                "shipping_address.country_code",
                "shipping_address.province",
                "shipping_address.postal_code",
                "item_total",
                "total",
                "locale",
                "email",
                "customer_id",
              ]),
              ...context,
              quantity: i.quantity,
              is_custom_price:
                i.is_custom_price ??
                (i.unit_price !== null && i.unit_price !== undefined),
            },
          })),
      ),
    });
    const updates = transform(
      { input, variants, prices },
      ({ input, variants, prices }) => {
        const pricesById: Record<string, CalculatedPriceSet> = prices;
        return (input.cart.items ?? []).map((item: any) => {
          if (MathBN.lte(item.quantity, 0))
            throw new MedusaError(
              MedusaError.Types.INVALID_DATA,
              "Item quantity must be greater than 0",
            );
          if (item.variant_id) {
            const variant = variants.data.find(
              (v: any) => v.id === item.variant_id,
            );
            if (!variant || variant.product?.status !== "published")
              throw new MedusaError(
                MedusaError.Types.INVALID_DATA,
                `Variant ${item.variant_id} does not exist or is not published`,
              );
          }
          if (
            !item.variant_id ||
            (item.is_custom_price ??
              (item.unit_price !== null && item.unit_price !== undefined))
          )
            return {
              selector: { id: item.id },
              data: {
                unit_price: item.unit_price,
                is_tax_inclusive: item.is_tax_inclusive,
              },
            };
          const price = pricesById[item.id];
          if (
            !price ||
            price.calculated_amount === null ||
            price.calculated_amount === undefined
          )
            throw new MedusaError(
              MedusaError.Types.INVALID_DATA,
              `Variant ${item.variant_id} does not have a price`,
            );
          const isSale =
            price.calculated_price?.price_list_type === PriceListType.SALE;
          return {
            selector: { id: item.id },
            data: {
              unit_price: price.calculated_amount,
              is_tax_inclusive: !!price.is_calculated_price_tax_inclusive,
              compare_at_unit_price:
                item.compare_at_unit_price !== null &&
                item.compare_at_unit_price !== undefined
                  ? item.compare_at_unit_price
                  : isSale &&
                      price.original_amount !== null &&
                      !MathBN.eq(price.original_amount, price.calculated_amount)
                    ? price.original_amount
                    : item.compare_at_unit_price,
              is_custom_price: false,
            },
          };
        });
      },
    );
    const updated = updateLineItemsStep({ id: input.cart.id, items: updates });
    return new WorkflowResponse(updated);
  },
);

const b2bRefreshCompanyCartWorkflow = createWorkflow(
  "b2b-refresh-company-cart",
  (input: RefreshCompanyCartInput) => {
    acquireLockStep({ key: input.cart_id, timeout: 2, ttl: 120 });
    const guarded = guardCompanyCartRefreshStep(input);
    const initial = readCompanyCartRefreshStep(
      transform({ input, guarded }, ({ input }) => input),
    );
    const repriced = when(
      "b2b-force-refresh-company-lines",
      { input },
      ({ input }) => !!input.force_refresh,
    ).then(() =>
      b2bRepriceCompanyCartLinesWorkflow.runAsStep({
        input: { cart: initial.cart, additional_data: input.additional_data },
      }),
    );
    const state = readCompanyCartRefreshStep(
      transform({ input, initial, repriced }, ({ input }) => input),
    ).config({ name: "b2b-refetch-company-cart-after-lines" });
    const taxes = when(
      "b2b-force-refresh-company-taxes",
      { input, state },
      ({ input }) => !!input.force_refresh,
    ).then(() =>
      updateTaxLinesWorkflow.runAsStep({
        input: {
          cart_id: input.cart_id,
          force_tax_calculation: input.force_tax_calculation,
        },
      }),
    );
    const upserted = when(
      "b2b-upsert-company-tax-lines",
      { input, state },
      ({ input }) =>
        !input.force_refresh &&
        (!!input.items?.length || !!input.shipping_methods?.length),
    ).then(() =>
      upsertTaxLinesWorkflow.runAsStep({
        input: transform({ input, state }, ({ input, state }) => ({
          cart: state.cart,
          items: input.items ?? [],
          shipping_methods: input.shipping_methods ?? [],
          force_tax_calculation: input.force_tax_calculation,
        })),
      }),
    );
    const promotions = updateCompanyCartPromotionsWorkflow.runAsStep({
      input: transform(
        { input, state, taxes, upserted },
        ({ input, state }) => ({
          ...input,
          promo_codes:
            input.promo_codes ??
            (state.cart.promotions ?? [])
              .map((p: any) => p.code)
              .filter(Boolean),
          action: PromotionActions.REPLACE,
          audit_internal_refresh: true,
          force_refresh_payment_collection: false,
        }),
      ),
    });
    const translated = when(
      "b2b-refresh-company-item-translations",
      { input, promotions },
      ({ input }) => !!input.locale,
    ).then(() =>
      updateCartItemsTranslationsStep({
        cart_id: input.cart_id,
        locale: input.locale!,
        items: state.cart.items,
      }),
    );
    const paymentState = readCompanyCartRefreshStep(
      transform({ input, promotions, translated }, ({ input }) => input),
    ).config({ name: "b2b-company-cart-before-payment-refresh" });
    const payment = refreshPaymentCollectionForCartWorkflow.runAsStep({
      input: { cart: paymentState.cart },
    });
    const final = readCompanyCartRefreshStep(
      transform({ input, payment }, ({ input }) => input),
    ).config({ name: "b2b-refetch-company-cart-final" });
    releaseLockStep({
      key: transform({ input, final }, ({ input }) => input.cart_id),
    });
    return new WorkflowResponse(final.cart);
  },
);
export {
  b2bRefreshCompanyCartWorkflow as refreshCompanyCartWorkflow,
  b2bRepriceCompanyCartLinesWorkflow as repriceCompanyCartLinesWorkflow,
};
