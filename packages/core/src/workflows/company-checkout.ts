import { activePaymentAttempt, verifyPaymentAttempt } from "../lib/company-payment-authorization";
import { recordCartActionStep } from "./cart-action-audit";
import { refreshCompanyCartWorkflow } from "./company-cart-refresh";
import { randomUUID } from "node:crypto";
import {
  checkoutCartFingerprint,
  invokeCompanyCheckout,
  type CheckoutEnvelope,
} from "../lib/checkout-invocation";
import { protectedValidationHook } from "../lib/protected-hook";
import {
  createHook,
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
  transform,
  when,
} from "@medusajs/framework/workflows-sdk";
import {
  completeCartWorkflow,
  acquireLockStep,
  releaseLockStep,
} from "@medusajs/medusa/core-flows";
import { core, requireCart, getCart } from "../lib/context";
import { assertCheckoutContact } from "../lib/checkout-contact";
import { assertCartPurchasable } from "../lib/cart-hold";
import {
  MedusaError,
  Modules,
  PaymentSessionStatus,
} from "@medusajs/framework/utils";

import { persistedNativeStep } from "./persisted-native-step";
import {
  checkoutPurchaseInput,
  hookSnapshot,
  validatePurchase,
} from "../lib/extension-runtime";

const b2bCheckoutLockOwner = createStep(
  "b2b-checkout-lock-owner",
  async (cartId: string) =>
    new StepResponse(`b2b-checkout:${cartId}:${randomUUID()}`),
);
const refreshPersistedCartItems = persistedNativeStep(
  refreshCompanyCartWorkflow,
);
const b2bCaptureNativeCheckout = createStep(
  "b2b-capture-native-checkout",
  async (input: Omit<CheckoutEnvelope, "cart_fingerprint">, { container }) =>
    new StepResponse({
      ...input,
      cart_fingerprint: checkoutCartFingerprint(
        await getCart(container, input.checked.cart_id),
      ),
    }),
);
const completePersistedCart = persistedNativeStep(completeCartWorkflow, {
  input: (envelope: CheckoutEnvelope) => ({ id: envelope.checked.cart_id }),
  invoke: invokeCompanyCheckout,
});

export type CompleteCompanyCartInput = {
  company_id: string;
  cart_id: string;
  customer_id: string;
};
const b2bPrepareCompanyCheckout = createStep(
  "b2b-prepare-company-checkout",
  async (input: CompleteCompanyCartInput, { container }) => {
    const cart = await requireCart(
      container,
      input.company_id,
      input.cart_id,
      input.customer_id,
    );
    if (!cart.completed_at) {
      // Under the raw cart_id lock: a hold cannot be placed until this checkout ends.
      await assertCartPurchasable(container, cart.id);
      assertCheckoutContact(cart);
      const authorizedSessionIds = (
        cart.payment_collection?.payment_sessions ?? []
      )
        .filter(
          (session: { status: string }) =>
            session.status === PaymentSessionStatus.AUTHORIZED ||
            session.status === PaymentSessionStatus.CAPTURED,
        )
        .map((session: { id: string }) => session.id);
      if (authorizedSessionIds.length) {
        const payments = await container.resolve(Modules.PAYMENT).listPayments(
          { payment_session_id: authorizedSessionIds },
          {
            select: ["id", "canceled_at"],
            take: authorizedSessionIds.length,
          },
        );
        if (
          payments.some(
            (payment: { canceled_at?: Date | string | null }) =>
              payment.canceled_at,
          )
        )
          throw new MedusaError(
            MedusaError.Types.INVALID_DATA,
            "Payment authorization was canceled. Create new payment sessions before completing this cart.",
          );
      }
    }
    const attempt=cart.completed_at?undefined:await activePaymentAttempt(container,cart.id);
    if(attempt && !cart.completed_at)await verifyPaymentAttempt(container,attempt,cart,input);
    return new StepResponse({ ...input, completed: !!cart.completed_at, has_payment_attempt:!!attempt });
  },
);
const b2bCheckCurrentCheckoutActor = createStep(
  "b2b-check-current-checkout-actor",
  async (input: CompleteCompanyCartInput, { container }) => {
    await requireCart(
      container,
      input.company_id,
      input.cart_id,
      input.customer_id,
    );
    return new StepResponse(input);
  },
);
/** Under the checkout lock, after the current actor was rechecked and before the
 * native completion. An already completed cart is a replay: nothing to validate. */
const b2bValidateCompanyCheckout = createStep(
  "b2b-validate-company-checkout",
  async (
    input: CompleteCompanyCartInput & { completed?: boolean },
    { container },
  ) => {
    if (input.completed) return new StepResponse(null);
    const cart = await getCart(container, input.cart_id);
    const purchase = checkoutPurchaseInput(cart, {
      company_id: input.company_id,
      customer_id: input.customer_id,
    });
    await validatePurchase(container, purchase);
    return new StepResponse(purchase);
  },
);
/**
 * Under the checkout lock, after validation and before the native completion:
 * durable Core origin that the order inherits from the cart metadata. Native
 * completion commits the order before its orderCreated hook attaches the
 * attribution and binds the placement; the live placement keeps the order out
 * of the personal segment before attribution and during any compensation.
 */
const b2bOpenCompanyCheckoutPlacement = createStep(
  "b2b-open-company-checkout-placement",
  async (
    input: CompleteCompanyCartInput & { completed?: boolean },
    { container },
  ) => {
    if (input.completed) return new StepResponse(null);
    const cart = await getCart(container, input.cart_id);
    const existing = await activePaymentAttempt(container,cart.id);
    if(existing){await verifyPaymentAttempt(container,existing,cart,input);return new StepResponse(existing.placement_id,null);}
    const placement = await core(container).createOrderPlacements({
      company_id: input.company_id,
      customer_id: cart.customer_id ?? null,
      cart_id: cart.id,
      origin: "store",
    });
    await container.resolve(Modules.CART).updateCarts(cart.id, {
      metadata: { ...cart.metadata, b2b_placement: placement.id },
    });
    return new StepResponse(placement.id, placement.id);
  },
  async (placementId, { container }) => {
    if (placementId)
      await core(container).softDeleteOrderPlacements([placementId]);
  },
);
const b2bRecordCompanyPlacement = createStep(
  "b2b-record-company-placement",
  async (
    input: { order_id: string; checkout: CompleteCompanyCartInput },
    { container },
  ) => {
    const svc = core(container),
      cart = await getCart(container, input.checkout.cart_id);
    const placementId = cart.metadata?.b2b_placement;
    const [cartContext] = await svc.listCartContexts({ cart_id: cart.id });
    const company = await svc.retrieveCompany(input.checkout.company_id);
    const { context } = await svc.attachOrderContext({
      order_id: input.order_id,
      company_id: company.id,
      customer_id: cartContext.customer_id,
      origin: "store",
      snapshot_version: 1,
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
      placed_by_actor_type: "customer",
      placed_by_actor_id: input.checkout.customer_id,
      // Idempotent: the native hook already bound it; the placement stays live.
      placement_id: typeof placementId === "string" ? placementId : null,
    });
    // Native orderCreated attaches attribution inside its compensation; the service fills placed_by once.
    return new StepResponse({
      id: input.order_id,
      order_id: input.order_id,
      company_id: company.id,
      customer_id: cartContext.customer_id,
      placed_by_actor_type: context.placed_by_actor_type ?? "customer",
      placed_by_actor_id: context.placed_by_actor_type
        ? (context.placed_by_actor_id ?? null)
        : input.checkout.customer_id,
      origin: "store",
    });
  },
);

export const completeCompanyCartWorkflow = createWorkflow(
  { name: "b2b-complete-company-cart", store: true },
  (input: CompleteCompanyCartInput) => {
    // An interrupted acquire may leave a non-expiring lock. Persist its
    // owner before the first side effect, even if neither acquire returns.
    const lockOwner = b2bCheckoutLockOwner(input.cart_id).config({ store: true });
    const lockKey = transform(input, (data) => `b2b-checkout:${data.cart_id}`);
    acquireLockStep({
      key: lockKey,
      timeout: 30,
      ttl: 0,
      executeOnSubWorkflow: true,
      ownerId: lockOwner,
    }).config({ store: true });
    // Lock order: b2b-checkout:{cart}, then the raw cart_id shared with native mutators
    // and holds. The persisted native completion skips its own lock as a sub-workflow.
    const cartLockKey = transform(input, (data) => data.cart_id);
    acquireLockStep({
      key: cartLockKey,
      timeout: 30,
      ttl: 0,
      executeOnSubWorkflow: true,
      ownerId: lockOwner,
    }).config({ name: "b2b-acquire-checkout-cart-lock", store: true });
    const prepared = b2bPrepareCompanyCheckout(input);
    const refreshed = when(
      "b2b-checkout-needs-refresh",
      { prepared },
      ({ prepared }) => !prepared.completed && !prepared.has_payment_attempt,
    ).then(() =>
      refreshPersistedCartItems({
        // Internal placement refresh, not a cart.prepare edit. The current
        // Buyer is checked under these locks before and after the refresh.
        cart_id: prepared.cart_id,
      }),
    );
    const checked = b2bCheckCurrentCheckoutActor(
      transform({ prepared, refreshed }, ({ prepared }) => prepared),
    );
    const purchase = b2bValidateCompanyCheckout(checked);
    // Single-handler native hook; use the extension registry to compose several.
    // `purchase` is null when the cart was already completed (idempotent replay).
    // The payload is a dedicated frozen snapshot: the authorized `checked` input
    // (cart_id, company_id, customer_id) used below is never handed to the hook.
    const validateCompanyCheckout = createHook("validateCompanyCheckout", {
      purchase: transform({ purchase }, ({ purchase }) =>
        hookSnapshot(purchase),
      ),
    });
    const placement = b2bOpenCompanyCheckoutPlacement(checked);
    const nativeEnvelope = b2bCaptureNativeCheckout(
      transform(
        { checked, placement, purchase, lockOwner },
        ({ checked, purchase, lockOwner }) => ({
          checked,
          purchase,
          owner_id: lockOwner,
        }),
      ),
    );
    const order = completePersistedCart(nativeEnvelope);
    const placed = b2bRecordCompanyPlacement({
      order_id: order.id,
      checkout: checked,
    }).config({ store: true });
    const activity = recordCartActionStep(transform({ input, placed, prepared }, ({ input, placed, prepared }) => ({ ...input, action: "completed" as const, details: { order_id: placed.order_id }, skip: prepared.completed === true }))).config({ store: true });
    const cartReleased = releaseLockStep({
      key: transform({ cartLockKey, placed, activity }, ({ cartLockKey }) => cartLockKey),
      executeOnSubWorkflow: true,
      ownerId: lockOwner,
    }).config({ name: "b2b-release-checkout-cart-lock" });
    releaseLockStep({
      key: transform({ lockKey, cartReleased }, ({ lockKey }) => lockKey),
      executeOnSubWorkflow: true,
      ownerId: lockOwner,
    });
    return new WorkflowResponse(placed, { hooks: [validateCompanyCheckout] });
  },
);

completeCompanyCartWorkflow.hooks.validateCompanyCheckout =
  protectedValidationHook(
    completeCompanyCartWorkflow.hooks.validateCompanyCheckout,
  );
