import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk";
import { createPaymentSessionsWorkflow } from "@medusajs/medusa/core-flows";
import { Modules } from "@medusajs/framework/utils";
import { requirePurchasableCart, cartHasOrder } from "../lib/cart-hold";
import { assertCheckoutContact } from "../lib/checkout-contact";
import { activePaymentAttempt, prepareCompanyPaymentAuthorization, verifyPaymentAttempt, assertCompanyPaymentSelection, withCheckoutActor } from "../lib/company-payment-authorization";
import { paymentConflict,capturePaymentReview,assertPaymentReview, record } from "../lib/company-payment-snapshot";
import { canonicalPaymentAmount, canonicalPaymentAmountString, preparePaymentProviderData } from "../lib/payment-provider-data";
import { getCart, requireCart } from "../lib/context";
import type { CompanyCartInput } from "./company-cart-mutations";

type PaymentInput=CompanyCartInput & {provider_id:string;data?:Record<string,unknown>;payment_collection_id?:string;expected_cart_updated_at?:string};
export const guardCompanyPaymentPreparationStep=createStep(
  "guard-company-payment-preparation",
  async(input:PaymentInput,{container})=>{
    const cart=await requirePurchasableCart(container,input.company_id,input.cart_id,input.customer_id);
    if(await cartHasOrder(container,cart))paymentConflict("Completed carts cannot create payment sessions");
    const review_fingerprint=capturePaymentReview(cart,input.expected_cart_updated_at);
    assertCheckoutContact(cart);
    // This prepares a placement candidate, not an ordinary cart.prepare edit.
    // Current placement policy and exact approved snapshot are checked after
    // refresh, before any receipt or provider operation.
    const attempt=await activePaymentAttempt(container,cart.id);
    if(attempt){
      await verifyPaymentAttempt(container,attempt,cart,input);
      if(attempt.provider_id!==input.provider_id)paymentConflict("Reconcile the existing provider before selecting another payment method");
    }
    return new StepResponse({
      cart_id:cart.id,
      payment_collection_id:cart.payment_collection?.id??null,
      has_attempt:!!attempt,
      bound_session_id:attempt?.payment_session_id??null,
      review_fingerprint,
    });
  },
);
export const assertCompanyPaymentReviewStep=createStep(
  "assert-company-payment-review",
  async(input:{cart_id:string;review_fingerprint?:string},{container})=>{
    if(input.review_fingerprint!==undefined)assertPaymentReview(await getCart(container,input.cart_id),input.review_fingerprint);
    return new StepResponse({cart_id:input.cart_id});
  },
);
/** Stored input carries the verified actor. The receipt precedes every provider effect.
 * Compensation deliberately never releases receipts or deletes a fundable session. */
export const createAuthorizedCompanyPaymentStep=createStep(
  {name:"b2b-create-authorized-company-payment",store:true},
  async(input:PaymentInput,{container,idempotencyKey})=>{
    const attempt=await prepareCompanyPaymentAuthorization(container,input,input.provider_id);
    if(attempt.state==="session_bound" && attempt.payment_session_id){
      return new StepResponse(await container.resolve(Modules.PAYMENT).retrievePaymentSession(attempt.payment_session_id));
    }
    if(!attempt.payment_collection_id)paymentConflict("The native payment collection is not attached to the cart");
    // Current request/workflow scope contains optional host adapters. A native
    // payment singleton may have been guarded earlier from the root container.
    const cart=await requireCart(container,input.company_id,input.cart_id,input.customer_id);
    await verifyPaymentAttempt(container,attempt,cart,input);
    await assertCompanyPaymentSelection(container,cart,input.provider_id);
    const amount=canonicalPaymentAmount(cart,attempt.payment_collection_id,record(cart.payment_collection).amount);
    const data=await preparePaymentProviderData(container,{
      provider_id:input.provider_id,cart_id:cart.id,payment_collection_id:attempt.payment_collection_id,
      customer_id:input.customer_id,company_id:input.company_id,
      amount:canonicalPaymentAmountString(amount),currency_code:cart.currency_code,
    },input.data);
    // The parent owns the cart lock through provider creation and activity recording.
    // Run inside the verified actor scope and pass the real parent step key, as
    // runAsStep does. Medusa must neither reacquire nor release our cart lock.
    const { result } = await withCheckoutActor(input, container, () =>
      createPaymentSessionsWorkflow(container).run({
        context: { parentStepIdempotencyKey: idempotencyKey },
        input: {
          payment_collection_id: attempt.payment_collection_id!,
          provider_id: input.provider_id,
          data,
          customer_id: input.customer_id,
        },
      }),
    );
    return new StepResponse(result);
  },
);
