import { cartActionLine } from "../lib/cart-action-details";
import { recordCartActionStep } from "./cart-action-audit";
import { refreshCompanyCartWorkflow } from "./company-cart-refresh";
import type {
  AdditionalData,
  UpdateLineItemInCartWorkflowInputDTO,
} from "@medusajs/framework/types";
import {
  CartWorkflowEvents,
  MathBN,
  QueryContext,
} from "@medusajs/framework/utils";
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
  transform,
  when,
} from "@medusajs/framework/workflows-sdk";
import {
  acquireLockStep,
  releaseLockStep,
  useQueryGraphStep,
  findLineItemToUpdateStep,
  validateCartStep,
  validateVariantPricesStep,
  prepareLineItemUpdateStep,
  updateLineItemsStepWithSelector,
  confirmVariantInventoryWorkflow,
  emitEventStep,
} from "@medusajs/medusa/core-flows";
import { guardCompanyCartMutation } from "../lib/cart-hold";
import { cartPricingHook } from "../lib/commercial-hooks";
import { validateCartItemsPurchase } from "../lib/extension-runtime";
import {
  deleteCompanyCartItemsWorkflow,
  type CompanyCartInput,
} from "./company-cart-mutations";

export type UpdateCompanyCartLineItemInput = CompanyCartInput &
  UpdateLineItemInCartWorkflowInputDTO &
  AdditionalData;

const b2bGuardCompanyLineItemUpdateStep = createStep(
  "b2b-guard-company-line-item-update",
  async (input: UpdateCompanyCartLineItemInput, { container }) =>
    new StepResponse(
      await guardCompanyCartMutation(container, {
        company_id: input.company_id,
        customer_id: input.customer_id,
        cart_id: input.cart_id,
        line_ids: [input.item_id],
      }),
    ),
);

const b2bCompanyLineItemPricingContextStep = createStep(
  "b2b-company-line-item-pricing-context",
  async ({ cart }: { cart: any }, { container }) =>
    // Resolve from persisted Cart attribution. Caller-provided additional_data
    // must not redirect Company context after the authorization check.
    cartPricingHook({ cart }, { container }),
);

/** Read-only extension policy on the complete resulting cart, after the Company
 * guard and under the cart lock, before inventory checks and the line write. */
const b2bValidateCompanyLineItemPurchaseStep = createStep(
  "b2b-validate-company-line-item-purchase",
  async (
    {
      input,
      cart,
      item,
    }: { input: UpdateCompanyCartLineItemInput; cart: any; item: any },
    { container },
  ) => {
    const quantity = Number(input.update.quantity ?? item.quantity);
    await validateCartItemsPurchase(
      container,
      cart,
      { company_id: input.company_id, customer_id: input.customer_id },
      item.variant_id ? [{ variant_id: item.variant_id, quantity }] : [],
      { line_id: item.id, quantity },
    );
    return new StepResponse(true);
  },
);

/** Company-only quantity mutation. Native public steps keep inventory, price
 * preparation, compensation and refresh semantics. A composing parent must hold
 * the raw cart_id lock, as with the other Company Cart wrappers. */
const b2bUpdateCompanyCartLineItemWorkflow = createWorkflow(
  { name: "b2b-update-company-cart-line-item", idempotent: false },
  (input: UpdateCompanyCartLineItemInput) => {
    acquireLockStep({ key: input.cart_id, timeout: 2, ttl: 30 });
    const guard = b2bGuardCompanyLineItemUpdateStep(input);
    const { data: cart } = useQueryGraphStep({
      entity: "cart",
      fields: [
        "*",
        "items.*",
        "customer.*",
        "customer.groups.*",
        "region.*",
        "shipping_address.*",
      ],
      filters: { id: guard.cart_id },
      options: { isList: false, throwIfKeyNotFound: true },
    }).config({ name: "b2b-get-line-item-cart" });
    const { item, variantIds } = findLineItemToUpdateStep({ cart, input });
    validateCartStep({ cart });
    const context = b2bCompanyLineItemPricingContextStep({ cart });
    const remove = transform(
      { input },
      ({ input }) =>
        input.update.quantity !== undefined &&
        MathBN.eq(input.update.quantity, 0),
    );
    const removed = when(
      "b2b-remove-zero-quantity-line",
      { remove },
      ({ remove }) => remove,
    ).then(() =>
      deleteCompanyCartItemsWorkflow.runAsStep({
        input: {
          cart_id: guard.cart_id,
          company_id: input.company_id,
          customer_id: input.customer_id,
          ids: [input.item_id],
        },
      }),
    );
    const variants = when(
      "b2b-fetch-company-line-variant",
      { variantIds, remove },
      ({ variantIds, remove }) => !!variantIds.length && !remove,
    ).then(() => {
      const queryContext = transform(
        { cart, item, input, context },
        ({ cart, item, input, context }) =>
          QueryContext({
            id: cart.id,
            sales_channel_id: cart.sales_channel_id,
            shipping_address: cart.shipping_address,
            item_total: cart.item_total,
            total: cart.total,
            locale: cart.locale,
            email: cart.email,
            ...context,
            quantity: input.update.quantity ?? item.quantity,
            currency_code: cart.currency_code,
            region_id: cart.region_id,
            region: cart.region,
            customer_id: cart.customer_id,
          }),
      );
      const { data: variants } = useQueryGraphStep({
        entity: "variants",
        filters: { id: variantIds },
        fields: [
          "id",
          "manage_inventory",
          "allow_backorder",
          "calculated_price.*",
          "inventory_items.inventory_item_id",
          "inventory_items.variant_id",
          "inventory_items.required_quantity",
          "inventory_items.inventory.location_levels.stocked_quantity",
          "inventory_items.inventory.location_levels.reserved_quantity",
          "inventory_items.inventory.location_levels.raw_stocked_quantity",
          "inventory_items.inventory.location_levels.raw_reserved_quantity",
          "inventory_items.inventory.location_levels.location_id",
          "inventory_items.inventory.location_levels.stock_locations.id",
          "inventory_items.inventory.location_levels.stock_locations.name",
          "inventory_items.inventory.location_levels.stock_locations.sales_channels.id",
          "inventory_items.inventory.location_levels.stock_locations.sales_channels.name",
        ],
        context: { calculated_price: queryContext },
      }).config({ name: "b2b-fetch-company-line-variant-prices" });
      validateVariantPricesStep({ variants });
      return variants;
    });
    const updated = when(
      "b2b-update-nonzero-quantity-line",
      { remove },
      ({ remove }) => !remove,
    ).then(() => {
      // Quantity 0 takes the removal branch above: a removal is never refused.
      b2bValidateCompanyLineItemPurchaseStep({ input, cart, item });
      const inventory = confirmVariantInventoryWorkflow.runAsStep({
        input: {
          sales_channel_id: cart.sales_channel_id,
          variants,
          items: transform({ item, input }, ({ item, input }) => [
            { ...item, quantity: input.update.quantity ?? item.quantity },
          ]),
        },
      });
      const prepared = prepareLineItemUpdateStep({
        input: transform({ input, inventory }, ({ input }) => input),
        variants,
        item,
      });
      const written = updateLineItemsStepWithSelector(prepared);
      return refreshCompanyCartWorkflow.runAsStep({
        input: transform({ input, guard, written }, ({ input, guard }) => ({
          cart_id: guard.cart_id,
          additional_data: input.additional_data,
        })),
      });
    });
    const event = emitEventStep({
      eventName: CartWorkflowEvents.UPDATED,
      data: transform({ guard, removed, updated }, ({ guard }) => ({
        id: guard.cart_id,
      })),
    });
    const activity = recordCartActionStep(transform({ input, event, item }, ({ input, item }) => ({ ...input, action: "item_updated" as const, skip: input.update.quantity !== undefined && MathBN.eq(input.update.quantity, 0), details: { items: [cartActionLine({ ...item, quantity: input.update.quantity }, Number(item.quantity), input.update.quantity === undefined ? undefined : MathBN.convert(input.update.quantity).toNumber())] } })));
    releaseLockStep({
      key: transform({ activity, guard, event }, ({ guard }) => guard.cart_id),
    });
    return new WorkflowResponse(undefined);
  },
);

export { b2bUpdateCompanyCartLineItemWorkflow as updateCompanyCartLineItemWorkflow };
