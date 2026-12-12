import { recordCartActionStep } from "./cart-action-audit";
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
  transform,
  when,
} from "@medusajs/framework/workflows-sdk";
import { MathBN, PromotionActions } from "@medusajs/framework/utils";
import {
  acquireLockStep,
  releaseLockStep,
  getPromotionCodesToApply,
  refreshCartPromotionAdjustmentsWorkflow,
  refreshPaymentCollectionForCartWorkflow,
  removeShippingMethodFromCartStep,
  updateShippingMethodsStep,
} from "@medusajs/medusa/core-flows";
import { cartPromotionHook } from "../lib/commercial-hooks";
import {
  guardCompanyCartRefreshStep,
  readCompanyCartRefreshStep,
  type CompanyCartRefreshIdentity,
} from "./company-cart-refresh-context";
import { resolveCompanyShippingOptionsWorkflow } from "./company-shipping-resolution";

export type UpdateCompanyCartPromotionsInput = CompanyCartRefreshIdentity & {
  promo_codes?: string[];
  action?: PromotionActions;
  audit_internal_refresh?: boolean;
  force_refresh_payment_collection?: boolean;
  additional_data?: Record<string, unknown>;
};
const b2bCompanyCartPromotionContextStep = createStep(
  "b2b-company-cart-promotion-context",
  async (input: { cart: any }, { container }) =>
    new StepResponse((await cartPromotionHook(input, { container })).output),
);

const b2bRefreshCompanyCartShippingMethodsWorkflow = createWorkflow(
  "b2b-refresh-company-cart-shipping-methods",
  (input: CompanyCartRefreshIdentity) => {
    const state = readCompanyCartRefreshStep(input);
    const refreshed = when(
      "b2b-has-company-shipping-methods",
      { state },
      ({ state }) => !!state.cart.shipping_methods?.length,
    ).then(() => {
      const resolved = resolveCompanyShippingOptionsWorkflow.runAsStep({
        input: transform({ input, state }, ({ input, state }) => ({
          ...input,
          allow_unavailable: true,
          options: Array.from(
            new Map<string, { id: string; data?: Record<string, unknown> }>(
              (state.cart.shipping_methods ?? [])
                .filter((m: any) => m.shipping_option_id)
                .map((m: any) => [
                  m.shipping_option_id,
                  { id: m.shipping_option_id, data: m.data ?? {} },
                ]),
            ).values(),
          ),
        })),
      });
      const changes = transform({ state, resolved }, ({ state, resolved }) => {
        const methods = state.cart.shipping_methods ?? [];
        const profiles = new Set(
          (state.cart.items ?? [])
            .filter((i: any) => i.requires_shipping)
            .map((i: any) => i.variant?.product?.shipping_profile?.id)
            .filter(Boolean),
        );
        const remove: string[] = [];
        const update = [];
        let changed = false;
        for (const method of methods) {
          const option = resolved.options.find(
            (o) => o.id === method.shipping_option_id,
          );
          const price = option?.calculated_price;
          if (
            !option ||
            !price ||
            price.calculated_amount === null ||
            price.calculated_amount === undefined ||
            (methods.length > 1 &&
              option.shipping_profile_id &&
              !profiles.has(option.shipping_profile_id))
          ) {
            remove.push(method.id);
            changed = true;
            continue;
          }
          const taxInclusive = !!price.is_calculated_price_tax_inclusive;
          if (
            !MathBN.eq(method.amount, price.calculated_amount) ||
            !!method.is_tax_inclusive !== taxInclusive
          )
            changed = true;
          update.push({
            id: method.id,
            shipping_option_id: option.id,
            name: option.name,
            amount: price.calculated_amount,
            is_tax_inclusive: taxInclusive,
          });
        }
        return { remove, update, changed };
      });
      const removed = removeShippingMethodFromCartStep({
        shipping_method_ids: changes.remove,
      });
      const updated = updateShippingMethodsStep(
        transform({ changes, removed }, ({ changes }) => changes.update),
      );
      return transform({ changes, updated }, ({ changes }) => changes.changed);
    });
    return new WorkflowResponse(
      transform({ refreshed }, ({ refreshed }) => ({
        has_changes: !!refreshed,
      })),
    );
  },
);

const b2bUpdateCompanyCartPromotionsWorkflow = createWorkflow(
  "b2b-update-company-cart-promotions",
  (input: UpdateCompanyCartPromotionsInput) => {
    acquireLockStep({ key: input.cart_id, timeout: 2, ttl: 120 });
    const guarded = guardCompanyCartRefreshStep(input);
    const state = readCompanyCartRefreshStep(
      transform({ input, guarded }, ({ input }) => input),
    );
    const context = b2bCompanyCartPromotionContextStep({ cart: state.cart });
    const codes = getPromotionCodesToApply({
      cart: state.cart,
      promo_codes: input.promo_codes,
      action: input.action,
    });
    const first = refreshCartPromotionAdjustmentsWorkflow.runAsStep({
      input: {
        cart_id: input.cart_id,
        cart: state.cart,
        promo_codes: codes,
        additional_promotion_context: context,
      },
    });
    // Read after adjustments: shipping rules can depend on the discounted item total.
    const shipping = b2bRefreshCompanyCartShippingMethodsWorkflow.runAsStep({
      input: transform({ input, first }, ({ input }) => input),
    });
    const second = when(
      "b2b-recompute-company-promotions-after-shipping",
      { shipping },
      ({ shipping }) => shipping.has_changes,
    ).then(() =>
      refreshCartPromotionAdjustmentsWorkflow
        .runAsStep({
          input: {
            cart_id: input.cart_id,
            promo_codes: codes,
            additional_promotion_context: context,
          },
        })
        .config({ name: "b2b-company-adjustments-after-shipping" }),
    );
    const payment = when(
      "b2b-company-promotions-refresh-payment",
      { input, shipping, second },
      ({ input }) => input.force_refresh_payment_collection === true,
    ).then(() => {
      const current = readCompanyCartRefreshStep(input).config({
        name: "b2b-company-promotions-before-payment",
      });
      return refreshPaymentCollectionForCartWorkflow.runAsStep({
        input: { cart: current.cart },
      });
    });
    const activity = recordCartActionStep(transform({ input, first, shipping, second, payment }, ({ input }) => ({ ...input, action: "promotions_updated" as const, skip: input.audit_internal_refresh === true })));
    releaseLockStep({
      key: transform(
        { activity, input, first, shipping, second, payment },
        ({ input }) => input.cart_id,
      ),
    });
    return new WorkflowResponse(
      transform({ first, second }, ({ first, second }) => ({
        skipped_promo_codes: (second ?? first).skipped_promo_codes,
      })),
    );
  },
);
export {
  b2bUpdateCompanyCartPromotionsWorkflow as updateCompanyCartPromotionsWorkflow,
  b2bRefreshCompanyCartShippingMethodsWorkflow as refreshCompanyShippingMethodsWorkflow,
};
