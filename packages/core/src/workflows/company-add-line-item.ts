import { cartActionLine } from "../lib/cart-action-details";
import { recordCartActionStep } from "./cart-action-audit";
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
  transform,
} from "@medusajs/framework/workflows-sdk";
import {
  CartWorkflowEvents,
  MathBN,
  MedusaError,
  PriceListType,
} from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import {
  acquireLockStep,
  releaseLockStep,
  useQueryGraphStep,
  getLineItemPricingQuantitiesStep,
  getVariantPriceSetsStep,
  getLineItemActionsStep,
  confirmVariantInventoryWorkflow,
  getTranslatedLineItemsStep,
  createLineItemsStep,
  updateLineItemsStep,
  emitEventStep,
} from "@medusajs/medusa/core-flows";
import type { CompanyCartInput } from "./company-cart-mutations";
import {
  companyCartWriteGuardStep,
  companyCartWritePricingStep,
} from "./company-cart-write-common";
import { refreshCompanyCartWorkflow } from "./company-cart-refresh";
import { validateCartItemsPurchase } from "../lib/extension-runtime";

export type AddCompanyCartLineItemsInput = CompanyCartInput & {
  items: { variant_id: string; quantity: number }[];
};
const itemSchema = z
  .object({
    variant_id: z.string().min(1),
    quantity: z.number().int().min(1).max(10000),
  })
  .strict();
const b2bValidateCompanyAddItemsStep = createStep(
  "b2b-validate-company-add-items",
  async ({ input }: { input: AddCompanyCartLineItemsInput; cart: any }) => {
    const parsed = z.array(itemSchema).min(1).safeParse(input.items);
    if (!parsed.success)
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Provide variant_id and a positive quantity for each item",
      );
    return new StepResponse(parsed.data);
  },
);

/** Read-only extension policy on the complete resulting cart, after the Company
 * guard and under the cart lock, before inventory checks and any line write. */
const b2bValidateCompanyAddItemsPurchaseStep = createStep(
  "b2b-validate-company-add-items-purchase",
  async (
    { input, cart, items }: { input: CompanyCartInput; cart: any; items: any[] },
    { container },
  ) => {
    await validateCartItemsPurchase(
      container,
      cart,
      { company_id: input.company_id, customer_id: input.customer_id },
      items,
    );
    return new StepResponse(true);
  },
);

/** Store Company items deliberately accept only variant+quantity: identity,
 * snapshots, current prices and tax inclusivity come from native product/pricing.
 * This small DTO preparation is owned by Manta; no private Medusa utility import.
 */
const b2bPrepareCompanyAddItemsStep = createStep(
  "b2b-prepare-company-add-items",
  async ({ cart, items, variants, prices }: any) => {
    const hydrated = variants.map((variant: any) => ({
      ...variant,
      calculated_price:
        prices[items.findIndex((i: any) => i.variant_id === variant.id)],
    }));
    const prepared = items.map((item: any, index: number) => {
      const variant = variants.find((v: any) => v.id === item.variant_id);
      if (!variant?.product || variant.product.status !== "published")
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Variant ${item.variant_id} does not exist or belongs to an unpublished product`,
        );
      const price = prices[index];
      if (
        price?.calculated_amount === undefined ||
        price.calculated_amount === null
      )
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Variant ${item.variant_id} does not have a price`,
        );
      const product = variant.product;
      const sale =
        price.calculated_price?.price_list_type === PriceListType.SALE;
      return {
        cart_id: cart.id,
        variant_id: variant.id,
        quantity: item.quantity,
        unit_price: price.calculated_amount,
        is_custom_price: false,
        compare_at_unit_price:
          sale && !MathBN.eq(price.original_amount, price.calculated_amount)
            ? price.original_amount
            : null,
        is_tax_inclusive: !!price.is_calculated_price_tax_inclusive,
        title: product.title,
        subtitle: variant.title,
        thumbnail: variant.thumbnail ?? product.thumbnail,
        product_id: product.id,
        product_title: product.title,
        product_description: product.description,
        product_subtitle: product.subtitle,
        product_type: product.type?.value ?? null,
        product_type_id: product.type?.id ?? null,
        product_collection: product.collection?.title ?? null,
        product_handle: product.handle,
        variant_sku: variant.sku,
        variant_barcode: variant.barcode,
        variant_title: variant.title,
        variant_option_values: variant.variant_option_values,
        is_discountable: product.discountable,
        is_giftcard: product.is_giftcard ?? false,
        metadata: {},
        requires_shipping:
          !!product.shipping_profile?.id ||
          !!variant.inventory_items?.some(
            (i: any) => i.inventory?.requires_shipping,
          ),
      };
    });
    return new StepResponse({ items: prepared, variants: hydrated });
  },
);

const b2bAddCompanyCartLineItemsWorkflow = createWorkflow(
  { name: "b2b-add-company-cart-line-items", idempotent: false },
  (input: AddCompanyCartLineItemsInput) => {
    acquireLockStep({ key: input.cart_id, timeout: 2, ttl: 30 });
    const cart = companyCartWriteGuardStep(input);
    const items = b2bValidateCompanyAddItemsStep({ input, cart });
    b2bValidateCompanyAddItemsPurchaseStep({ input, cart, items });
    const context = companyCartWritePricingStep(cart);
    const quantities = getLineItemPricingQuantitiesStep({ id: cart.id, items });
    const { data: variants } = useQueryGraphStep({
      entity: "variants",
      filters: {
        id: transform(items, (items) => items.map((i) => i.variant_id)),
      },
      fields: [
        "*",
        "product.*",
        "product.type.*",
        "product.collection.*",
        "product.shipping_profile.id",
        "inventory_items.*",
        "inventory_items.inventory.*",
        "inventory_items.inventory.location_levels.*",
        "inventory_items.inventory.location_levels.stock_locations.*",
        "inventory_items.inventory.location_levels.stock_locations.sales_channels.id",
      ],
    }).config({ name: "b2b-company-add-variants" });
    const prices = getVariantPriceSetsStep({
      data: transform(
        { cart, items, quantities, context },
        ({ cart, items, quantities, context }) =>
          items.map((item, index) => ({
            id: String(index),
            variantId: item.variant_id,
            context: {
              id: cart.id,
              sales_channel_id: cart.sales_channel_id,
              shipping_address: cart.shipping_address,
              item_total: cart.item_total,
              total: cart.total,
              locale: cart.locale,
              email: cart.email,
              region: cart.region,
              ...context,
              currency_code: cart.currency_code,
              region_id: cart.region_id,
              customer_id: cart.customer_id,
              quantity: quantities[index],
              is_custom_price: false,
            },
          })),
      ),
    });
    const prepared = b2bPrepareCompanyAddItemsStep({
      cart,
      items,
      variants,
      prices,
    });
    const { itemsToCreate, itemsToUpdate } = getLineItemActionsStep({
      id: cart.id,
      items: prepared.items,
    });
    const inventory = confirmVariantInventoryWorkflow.runAsStep({
      input: {
        sales_channel_id: cart.sales_channel_id,
        variants: prepared.variants,
        items,
        itemsToUpdate: transform(
          { itemsToCreate, itemsToUpdate },
          ({ itemsToCreate, itemsToUpdate }) =>
            [...itemsToUpdate, ...itemsToCreate].map((item) => {
              const data = "data" in item ? item.data : item;
              return { variant_id: data.variant_id, quantity: data.quantity };
            }),
        ),
      },
    });
    const translated = getTranslatedLineItemsStep({
      items: transform(
        { itemsToCreate, inventory },
        ({ itemsToCreate }) => itemsToCreate,
      ),
      variants,
      locale: cart.locale,
    });
    const created = createLineItemsStep({ id: cart.id, items: translated });
    const updated = updateLineItemsStep({
      id: cart.id,
      items: transform(
        { itemsToUpdate, inventory },
        ({ itemsToUpdate }) => itemsToUpdate,
      ),
    });
    const refreshed = refreshCompanyCartWorkflow.runAsStep({
      input: transform(
        { input, created, updated },
        ({ input, created, updated }) => ({
          company_id: input.company_id,
          customer_id: input.customer_id,
          cart_id: input.cart_id,
          items: created.concat(updated),
        }),
      ),
    });
    const emitted = emitEventStep({
      eventName: CartWorkflowEvents.UPDATED,
      data: transform({ cart, refreshed }, ({ cart }) => ({ id: cart.id })),
    });
    const activity = recordCartActionStep(transform({ input, emitted, created, updated, cart }, ({ input, created, updated, cart }) => ({ ...input, action: "items_added" as const, details: { items: [...created, ...updated].map((line: any) => cartActionLine(line, Number(cart.items?.find((old: any) => old.id === line.id)?.quantity || 0), Number(line.quantity))) } })));
    releaseLockStep({
      key: transform({ activity, cart, emitted }, ({ cart }) => cart.id),
    });
    return new WorkflowResponse(undefined);
  },
);
export { b2bAddCompanyCartLineItemsWorkflow as addCompanyCartLineItemsWorkflow };
