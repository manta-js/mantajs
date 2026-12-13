import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk";
import { createPaymentSessionsWorkflow } from "@medusajs/medusa/core-flows";
import { Modules } from "@medusajs/framework/utils";
import { requirePurchasableCart, cartHasOrder } from "../lib/cart-hold";
import { assertCheckoutContact } from "../lib/checkout-contact";
import { activePaymentAttempt, prepareCompanyPaymentAuthorization, verifyPaymentAttempt, withCheckoutActor } from "../lib/company-payment-authorization";
import { paymentConflict,capturePaymentReview,assertPaymentReview } from "../lib/company-payment-snapshot";
import { getCart } from "../lib/context";
import type { CompanyCartInput } from "./company-cart-mutations";

type PaymentInput=CompanyCartInput & {provider_id:string;data?:Record<string,unknown>;payment_collection_id?:string;expected_cart_updated_at?:string};
export const guardCompanyPaymentPreparationStep=createStep(
  "b2b-guard-payment-preparation",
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
    return new StepResponse({cart_id:cart.id,payment_collection_id:cart.payment_collection?.id??null,has_attempt:!!attempt,review_fingerprint});
  },
);
export const assertCompanyPaymentReviewStep=createStep(
  "b2b-assert-payment-review-after-refresh",
  async(input:{cart_id:string;review_fingerprint?:string},{container})=>{
    if(input.review_fingerprint!==undefined)assertPaymentReview(await getCart(container,input.cart_id),input.review_fingerprint);
    return new StepResponse({cart_id:input.cart_id});
  },
);
/** Stored input carries the verified actor. The receipt precedes every provider effect.
 * Compensation deliberately never releases receipts or deletes a fundable session. */
export const createAuthorizedCompanyPaymentStep=createStep(
  {name:"b2b-create-authorized-company-payment",store:true},
  async(input:PaymentInput,{container})=>{
    const attempt=await prepareCompanyPaymentAuthorization(container,input,input.provider_id);
    if(attempt.state==="session_bound" && attempt.payment_session_id){
      return new StepResponse(await container.resolve(Modules.PAYMENT).retrievePaymentSession(attempt.payment_session_id));
    }
    if(!attempt.payment_collection_id)paymentConflict("The native payment collection is not attached to the cart");
    const {result}=await withCheckoutActor(input,container,()=>createPaymentSessionsWorkflow(container).run({input:{payment_collection_id:attempt.payment_collection_id!,provider_id:input.provider_id,data:input.data,customer_id:input.customer_id}}));
    return new StepResponse(result);
  },
);
