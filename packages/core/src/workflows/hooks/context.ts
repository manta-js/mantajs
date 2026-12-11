import { persistCartAction } from "../../lib/cart-action-audit";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { prepareSalesOrder, salesCapability } from "../../sales-scope";
import { checkoutActor } from "../../lib/checkout-actor";
import { StepResponse } from "@medusajs/framework/workflows-sdk";
import {
  createCartWorkflow,
  addToCartWorkflow,
  updateLineItemInCartWorkflow,
  refreshCartItemsWorkflow,
  completeCartWorkflow,
  createOrderWorkflow,
} from "@medusajs/medusa/core-flows";
import {
  core,
  pricingContext,
  getCart,
  fail,
  requireCompany,
} from "../../lib/context";
import { assertCheckoutContact } from "../../lib/checkout-contact";
import {
  assertCartPurchasable,
  assertNativeCartMutable,
  cartHasOrder,
} from "../../lib/cart-hold";
import { applyCompanyOrderContact } from "../../lib/order-contact";
import { cartPricingHook as priceHook } from "../../lib/commercial-hooks";
import {
  extensionRegistry,
  validateNativeCheckoutPurchase,
} from "../../lib/extension-runtime";
/** Server-written placement name; the attribution binds it in its transaction. */
const placementOf = (metadata?: Record<string, unknown> | null) =>
  typeof metadata?.b2b_placement === "string" ? metadata.b2b_placement : null;
createCartWorkflow.hooks.setPricingContext(priceHook);
addToCartWorkflow.hooks.setPricingContext(priceHook);
updateLineItemInCartWorkflow.hooks.setPricingContext(priceHook);
// Refresh has no validate hook. This one runs after its cart_id lock and before any
// write, so a refresh-driven repricing (or a mutator composing it) leaves a held Cart.
refreshCartItemsWorkflow.hooks.setPricingContext(
  async (data: any, ctx: any) => {
    await assertNativeCartMutable(ctx.container, { id: data.cart_id });
    return priceHook(data, ctx);
  },
);
createOrderWorkflow.hooks.setPricingContext(priceHook);
createCartWorkflow.hooks.cartCreated(
  async ({ cart, additional_data }: any, { container, idempotencyKey }: any) => {
    const ctx = additional_data?.b2b;
    if (!ctx) return;
    await requireCompany(container, ctx.company_id, ctx.customer_id);
    const attached = await core(container).attachCartContext({
      cart_id: cart.id,
      company_id: ctx.company_id,
      customer_id: ctx.customer_id,
      origin: "store",
    });
    let activityId: string | null;
    try {
      activityId = await persistCartAction(container, { cart_id: cart.id, company_id: ctx.company_id, customer_id: ctx.customer_id, action: "created" }, idempotencyKey);
    } catch (error) {
      if (attached.created) await core(container).deleteCartContexts(attached.context.id);
      throw error;
    }
    return new StepResponse(undefined, { contextId: attached.created ? attached.context.id : undefined, activityId });
  },
  async (snapshot: { contextId?: string; activityId?: string | null } | string | undefined, { container }: any) => {
    if (typeof snapshot === "string") { await core(container).deleteCartContexts(snapshot); return; }
    if (snapshot?.activityId) await core(container).deleteCartActivities(snapshot.activityId);
    if (snapshot?.contextId) await core(container).deleteCartContexts(snapshot.contextId);
  },
);
completeCartWorkflow.hooks.validate(
  async ({ cart }: any, { container }: any) => {
    const [binding] = await core(container).listCartContexts({
      cart_id: cart.id,
    });
    if (binding || cart.metadata?.b2b_context) {
      // Runs under the native cart_id lock, also for processPayment completions.
      // A replay whose order already exists keeps returning it; a held Cart has no order.
      const replay = await cartHasOrder(container, cart);
      if (replay) return new StepResponse();
      await assertCartPurchasable(container, cart.id);
      await pricingContext(container, cart.id);
      const currentCart = await getCart(container, cart.id);
      assertCheckoutContact(currentCart);
      await validateNativeCheckoutPurchase(container, currentCart);
      if (container.hasRegistration("b2b_company_payment_options"))
        await container
          .resolve("b2b_company_payment_options")
          .assertCartAllowed(await getCart(container, cart.id));
    } else if (extensionRegistry(container)?.has("validatePurchase")) {
      if (!(await cartHasOrder(container, cart)))
        await validateNativeCheckoutPurchase(
          container,
          await getCart(container, cart.id),
        );
    }
    return new StepResponse();
  },
);
// Medusa2.22.x internal hook is isolated here; pinned consumer tests qualify this adapter.
(completeCartWorkflow.hooks as any).orderCreated(
  async ({ order_id, cart_id }: any, { container }: any) => {
    const cart = await getCart(container, cart_id);
    const [ctx] = await core(container).listCartContexts({ cart_id });
    if (!ctx) {
      if (cart.metadata?.b2b_context) fail("Business attribution is missing");
      return;
    }
    const company = await core(container).retrieveCompany(ctx.company_id);
    const actor = checkoutActor(cart_id, ctx.company_id);
    const attached = await core(container).attachOrderContext({
      order_id,
      company_id: ctx.company_id,
      customer_id: ctx.customer_id,
      placed_by_actor_type: actor ? "customer" : "system",
      placed_by_actor_id: actor?.customer_id ?? null,
      origin: "store",
      snapshot_version: 1,
      placement_id: placementOf(cart.metadata),
      snapshot: {
        company: {
          id: company.id,
          name: company.name,
          slug: company.slug,
          currency_code: company.currency_code,
        },
        billing_address: cart.billing_address,
        shipping_address: cart.shipping_address,
        contact_email: cart.email,
      },
    });
    try {
      await prepareSalesOrder(container, order_id, ctx.company_id, cart, {
        type: actor ? "customer" : "system",
        id: actor?.customer_id,
      });
    } catch (error) {
      if (attached.created)
        await core(container).deleteOrderContexts(attached.context.id);
      throw error;
    }
    return new StepResponse(
      undefined,
      attached.created ? attached.context.id : undefined,
    );
  },
  async (id: string | undefined, { container }: any) => {
    if (id) await core(container).deleteOrderContexts(id);
  },
);
createOrderWorkflow.hooks.orderCreated(
  async ({ order, additional_data }: any, { container }: any) => {
    const ctx = additional_data?.b2b;
    if (!ctx) return;
    const company = await core(container).retrieveCompany(ctx.company_id);
    const contactEmail = await applyCompanyOrderContact(
      container,
      order,
      ctx.contact_email,
    );
    const attached = await core(container).attachOrderContext({
      order_id: order.id,
      company_id: company.id,
      customer_id: ctx.customer_id ?? null,
      origin: ctx.origin || "system",
      snapshot_version: 1,
      placed_by_actor_type: ctx.actor_type || "system",
      placed_by_actor_id: ctx.actor_id ?? null,
      placement_id: ctx.placement_id ?? null,
      snapshot: {
        company: {
          id: company.id,
          name: company.name,
          slug: company.slug,
          currency_code: company.currency_code,
        },
        billing_address: order.billing_address,
        shipping_address: order.shipping_address,
        contact_email: contactEmail,
      },
    });
    try {
      if (salesCapability(container)) {
        const {
          data: [nativeKind],
        } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
          entity: "order",
          fields: ["id", "is_draft_order"],
          filters: { id: order.id },
        });
        if (nativeKind?.is_draft_order === false)
          await prepareSalesOrder(container, order.id, company.id, order, {
            type: ctx.actor_type || "system",
            id: ctx.actor_id,
          });
      }
    } catch (error) {
      if (attached.created)
        await core(container).deleteOrderContexts(attached.context.id);
      throw error;
    }
    return new StepResponse(
      undefined,
      attached.created ? attached.context.id : undefined,
    );
  },
  async (id: string | undefined, { container }: any) => {
    if (id) await core(container).deleteOrderContexts(id);
  },
);
