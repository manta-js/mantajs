import { randomUUID } from "node:crypto";
import { isCompensatedCheckoutPreparation } from "../extensions/registry";
import { cartHasOrder } from "./cart-hold";
import * as runtime from "./extension-runtime";
import type { MedusaContainer } from "@medusajs/framework/types";
import { Modules,ContainerRegistrationKeys,MedusaError } from "@medusajs/framework/utils";
import type { B2BCheckoutReceipts } from "../extensions/types";
import { core, getCart, requireCart, requireCompany } from "./context";
import { checkoutActor, type CheckoutActor, withCheckoutActor } from "./checkout-actor";
import { assertCheckoutContact } from "./checkout-contact";
import { paymentCandidate, paymentFingerprint, paymentConflict, record } from "./company-payment-snapshot";

export const PAYMENT_ATTEMPT_CONTEXT = "manta_checkout_attempt_id";
export type PaymentAttemptState = "preparing" | "prepared" | "provider_pending" | "session_bound" | "reconciliation_required" | "completing" | "committed" | "canceled";
export type PaymentAttempt = {
  id:string; cart_id:string; company_id:string; actor_customer_id:string; buyer_id:string;
  placement_id:string; idempotency_key:string; preparation_token:string; payment_collection_id:string|null;
  provider_id:string|null; payment_session_id:string|null; state:PaymentAttemptState;
  snapshot:Record<string,unknown>; snapshot_fingerprint:string; authority_fingerprint:string;
  receipts:B2BCheckoutReceipts; order_id:string|null; provider_attempted_at:string|Date|null;
};
type AttemptStore = {
  listCheckoutAttempts(filter:Record<string,unknown>,config?:Record<string,unknown>):Promise<PaymentAttempt[]>;
  createCheckoutAttempts(input:Record<string,unknown>):Promise<PaymentAttempt>;
  updateCheckoutAttempts(input:Record<string,unknown>):Promise<PaymentAttempt>;
  claimCheckoutAttemptForProvider(id:string):Promise<boolean>;
  bindCheckoutAttemptOrder(id:string,orderId:string):Promise<boolean>;
  markCheckoutAttemptReconciliation(id:string,reason:string):Promise<void>;
  finishCheckoutAttemptPreparation(id:string,token:string,receipts:B2BCheckoutReceipts):Promise<boolean>;
  cancelCheckoutAttemptPreparation(id:string,token:string,reason:string,receipts:B2BCheckoutReceipts):Promise<boolean>;
  claimCheckoutAttemptPreparation(id:string,previousToken:string,token:string):Promise<boolean>;
  completeCheckoutAttemptCancellation(id:string,token:string):Promise<boolean>;
};
const store=(scope:MedusaContainer)=>scope.resolve<AttemptStore>("b2b_core");
const active:PaymentAttemptState[]=["preparing","prepared","provider_pending","session_bound","reconciliation_required","completing"];
export async function paymentAttemptBySession(scope:MedusaContainer,cartId:string,sessionId:string){
  const [attempt]=await store(scope).listCheckoutAttempts({cart_id:cartId,payment_session_id:sessionId},{take:1});
  return attempt;
}
export async function activePaymentAttempt(scope:MedusaContainer,cartId:string) {
  const [attempt]=await store(scope).listCheckoutAttempts({cart_id:cartId,state:active},{take:1});
  return attempt;
}
export async function reconcilePaymentAttempt(scope:MedusaContainer,attempt:PaymentAttempt,reason:string):Promise<never> {
  await store(scope).markCheckoutAttemptReconciliation(attempt.id,reason);
  return paymentConflict(reason);
}
async function authority(scope:MedusaContainer,actor:CheckoutActor) {
  const company=await requireCompany(scope,actor.company_id,actor.customer_id,"orders.place");
  const [buyer]=await core(scope).listBuyers({company_id:actor.company_id,customer_id:actor.customer_id,active:true},{take:1});
  if(!buyer)paymentConflict("Company membership is no longer active");
  return {buyer_id:buyer.id,digest:paymentFingerprint({customer_id:actor.customer_id,buyer_id:buyer.id,role:buyer.role,active:buyer.active,company_id:company.id,status:company.status,currency_code:company.currency_code})};
}
/** A second Buyer cannot inherit a session. An otherwise valid authorization
 * remains resumable by the original payer when another colleague tries it. */
function assertOriginalPayer(attempt:PaymentAttempt,actor:CheckoutActor) {
  if(actor.customer_id!==attempt.actor_customer_id)
    throw new MedusaError(MedusaError.Types.CONFLICT,"Another Customer cannot take over an active payment authorization","payment_actor_conflict");
}
export async function verifyPaymentAttempt(scope:MedusaContainer,attempt:PaymentAttempt,cart:Record<string,unknown>,actor?:CheckoutActor) {
  if(attempt.cart_id!==cart.id || record(cart.metadata).b2b_placement!==attempt.placement_id || (actor && actor.company_id!==attempt.company_id))
    return reconcilePaymentAttempt(scope,attempt,"Payment attempt Cart or Company does not match");
  let verified:Awaited<ReturnType<typeof authority>>;
  try { verified=await authority(scope,{cart_id:attempt.cart_id,company_id:attempt.company_id,customer_id:attempt.actor_customer_id}); }
  catch { return reconcilePaymentAttempt(scope,attempt,"Payment actor membership is no longer available; retain the original authorization"); }
  const providers=new Set(runtime.extensionRegistry(scope)?.list().filter(extension=>typeof extension.completeCheckout==="function").map(extension=>extension.id));
  if(Object.keys(attempt.receipts).some(id=>!providers.has(id)))return reconcilePaymentAttempt(scope,attempt,"An initial receipt provider is absent; authorization retained");
  if(verified.digest!==attempt.authority_fingerprint || paymentFingerprint(paymentCandidate(cart))!==attempt.snapshot_fingerprint)
    return reconcilePaymentAttempt(scope,attempt,"Payment candidate or membership changed; reconcile the original authorization");
  if(attempt.state==="reconciliation_required" || attempt.state==="canceled")paymentConflict("Payment attempt requires reconciliation");
  if(actor)assertOriginalPayer(attempt,actor);
  return attempt;
}
/** Native tuple/Region/provider checks precede every extension hold. */
export async function assertCompanyPaymentSelection(scope:MedusaContainer,cart:Record<string,unknown>,providerId:string|null){
  if(providerId===null)return undefined;
  const collectionId=record(cart.payment_collection).id;
  if(typeof collectionId!=="string" || typeof cart.region_id!=="string")paymentConflict("A native Cart collection and Region are required before payment authorization");
  const query=scope.resolve<{graph(input:Record<string,unknown>):Promise<{data:Record<string,unknown>[]}>}>(ContainerRegistrationKeys.QUERY);
  const {data:collections}=await query.graph({entity:"payment_collection",fields:["id","cart.id","cart.region_id"],filters:{id:collectionId}});
  if(record(collections[0]?.cart).id!==cart.id || record(collections[0]?.cart).region_id!==cart.region_id)paymentConflict("Payment collection does not belong to this Cart and Region");
  const {data:regions}=await query.graph({entity:"region",fields:["id","payment_providers.id"],filters:{id:cart.region_id}});
  const regionProviders=regions[0]?.payment_providers;
  if(!Array.isArray(regionProviders) || !regionProviders.some(value=>record(value).id===providerId))paymentConflict("Selected payment provider is not enabled in the Cart Region");
  const enabled=await scope.resolve(Modules.PAYMENT).listPaymentProviders({id:providerId,is_enabled:true},{take:1});
  if(!enabled.some((provider:{id:string})=>provider.id===providerId))paymentConflict("Selected native payment provider is disabled");
  return Object.freeze({provider_id:providerId,payment_collection_id:collectionId});
}
/** Caller holds the raw Cart lock. This is the only pre-PSP financial admission. */
export async function prepareCompanyPaymentAuthorization(scope:MedusaContainer,actor:CheckoutActor,providerId:string|null) {
  let cart=await requireCart(scope,actor.company_id,actor.cart_id,actor.customer_id);
  if(await cartHasOrder(scope,cart))paymentConflict("Completed carts cannot create payment authorizations");
  assertCheckoutContact(cart);
  const selection=await assertCompanyPaymentSelection(scope,cart,providerId);
  const existing=await activePaymentAttempt(scope,cart.id);
  if(existing){
    await verifyPaymentAttempt(scope,existing,cart,actor);
    if(providerId!==null && existing.provider_id!==providerId)paymentConflict("Reconcile the existing provider before selecting another payment method");
    if(existing.state==="provider_pending" || existing.state==="completing")paymentConflict("Payment outcome is pending reconciliation");
    await runtime.validateCheckoutPurchase(scope,cart,{company_id:actor.company_id,customer_id:actor.customer_id});
    if(existing.state!=="preparing")return existing;
  }
  await runtime.validateCheckoutPurchase(scope,cart,{company_id:actor.company_id,customer_id:actor.customer_id});
  const identity=await authority(scope,actor);
  const token=randomUUID();
  let attempt=existing;
  if(attempt && !await store(scope).claimCheckoutAttemptPreparation(attempt.id,attempt.preparation_token,token))paymentConflict("Another invocation owns payment preparation");
  if(!attempt){
    const placement=await core(scope).createOrderPlacements({company_id:actor.company_id,customer_id:cart.customer_id??null,cart_id:cart.id,origin:"store"});
    await scope.resolve(Modules.CART).updateCarts(cart.id,{metadata:{...cart.metadata,b2b_placement:placement.id}});
    cart=await getCart(scope,cart.id);
    const snapshot=paymentCandidate(cart);
    attempt=await store(scope).createCheckoutAttempts({
      cart_id:cart.id,company_id:actor.company_id,actor_customer_id:actor.customer_id,buyer_id:identity.buyer_id,
      placement_id:placement.id,idempotency_key:`manta-checkout:${cart.id}:${placement.id}`,preparation_token:token,
      payment_collection_id:cart.payment_collection?.id??null,provider_id:providerId,payment_session_id:null,
      state:"preparing",snapshot,snapshot_fingerprint:paymentFingerprint(snapshot),authority_fingerprint:identity.digest,
      receipts:{},order_id:null,provider_attempted_at:null,
    });
  }
  const preparation=attempt;
  const input={...runtime.checkoutPrepareInput(cart,runtime.checkoutPurchaseInput(cart,{company_id:actor.company_id,customer_id:actor.customer_id})),idempotency_key:attempt.idempotency_key,...(selection?{payment_selection:selection}:{})};
  const registry=runtime.extensionRegistry(scope);
  let receipts:B2BCheckoutReceipts={};
  let prepared=false;
  let failureClaimed=false;
  try{
    receipts=registry?.has("prepareCheckout")?await registry.prepareCheckout(input,{container:scope},{
      claimFailureCompensation:async(partial)=>{
        failureClaimed=await store(scope).cancelCheckoutAttemptPreparation(preparation.id,token,"Checkout extension refused preparation",partial);
        return failureClaimed;
      },
    }):{};
    prepared=true;
    if(paymentFingerprint(paymentCandidate(await getCart(scope,cart.id)))!==attempt.snapshot_fingerprint)
      paymentConflict("Cart changed during payment preparation");
    if(!await store(scope).finishCheckoutAttemptPreparation(attempt.id,token,receipts))paymentConflict("Payment preparation ownership changed; preserve the successor authorization");
    const [current]=await store(scope).listCheckoutAttempts({id:attempt.id},{take:1});
    if(!current || ["canceled","reconciliation_required"].includes(current.state))paymentConflict("Payment preparation was interrupted; preserve any existing authorization");
    return current;
  }catch(error){
    // Claiming the failed preparation fences every provider and every later
    // preparer BEFORE compensation. Lost ownership means no cleanup at all.
    if(prepared)failureClaimed=await store(scope).cancelCheckoutAttemptPreparation(attempt.id,token,error instanceof Error?error.message:"Preparation refused",receipts);
    if(failureClaimed && prepared){
      if(Object.keys(receipts).length)await registry?.compensateCheckout(receipts,attempt.idempotency_key,{container:scope});
      await store(scope).completeCheckoutAttemptCancellation(attempt.id,token);
    }else if(failureClaimed && isCompensatedCheckoutPreparation(error)){
      await store(scope).completeCheckoutAttemptCancellation(attempt.id,token);
    }
    throw error;
  }
}
/** Native completion hooks may recover authority only from this server binding. */
export async function paymentAttemptForCart(scope:MedusaContainer,cart:Record<string,unknown>) {
  const sessions=record(cart.payment_collection).payment_sessions;
  const sessionIds=Array.isArray(sessions)?sessions.map(value=>record(value).id).filter((id):id is string=>typeof id==="string"):[];
  if(!sessionIds.length)return undefined;
  const attempts=await store(scope).listCheckoutAttempts({cart_id:cart.id,payment_session_id:sessionIds},{take:2});
  if(attempts.length!==1)return undefined;
  const attempt=attempts[0];
  if(attempt.payment_collection_id!==record(cart.payment_collection).id || !["session_bound","completing","committed"].includes(attempt.state))return undefined;
  await verifyPaymentAttempt(scope,attempt,cart);
  return attempt;
}
export async function verifiedPaymentActor(scope:MedusaContainer,cart:Record<string,unknown>,companyId:string):Promise<CheckoutActor|undefined> {
  const live=checkoutActor(String(cart.id),companyId);
  const attempt=await paymentAttemptForCart(scope,cart);
  if(live && attempt && live.company_id!==attempt.company_id)
    return reconcilePaymentAttempt(scope,attempt,"Payment attempt Company does not match");
  if(live && attempt)assertOriginalPayer(attempt,live);
  if(live)return live;
  return attempt && attempt.company_id===companyId?{cart_id:attempt.cart_id,company_id:attempt.company_id,customer_id:attempt.actor_customer_id}:undefined;
}
export async function initialPaymentHold(scope:MedusaContainer,cart:Record<string,unknown>) {
  const attempt=await paymentAttemptForCart(scope,cart);
  return attempt?{receipts:attempt.receipts,idempotency_key:attempt.idempotency_key,payment_attempt_id:attempt.id}:undefined;
}
export async function commitPaymentAttempt(scope:MedusaContainer,attemptId:string,orderId:string) {
  const [attempt]=await store(scope).listCheckoutAttempts({id:attemptId},{take:1});
  if(!attempt || (attempt.order_id && attempt.order_id!==orderId))paymentConflict("Payment attempt already belongs to another order");
  if(attempt.state==="committed" && attempt.order_id===orderId)return;
  const {data:orders}=await scope.resolve<{graph(input:Record<string,unknown>):Promise<{data:Record<string,unknown>[]}>}>(ContainerRegistrationKeys.QUERY).graph({entity:"order_cart",fields:["order_id","cart_id"],filters:{cart_id:attempt.cart_id,order_id:orderId}});
  if(!orders.some(row=>row.order_id===orderId))return reconcilePaymentAttempt(scope,attempt,"Order does not belong to the authorized native cart");
  const registry=runtime.extensionRegistry(scope);
  const providers=new Set(registry?.list().filter(extension=>typeof extension.completeCheckout==="function").map(extension=>extension.id));
  if(Object.keys(attempt.receipts).some(id=>!providers.has(id)))return reconcilePaymentAttempt(scope,attempt,"A receipt provider is absent; restore it before completing the payment");
  if(!await store(scope).bindCheckoutAttemptOrder(attempt.id,orderId))paymentConflict("Payment receipt already targets another placement or requires reconciliation");
  await registry?.completeCheckout(attempt.receipts,orderId,attempt.idempotency_key,{container:scope});
  await store(scope).updateCheckoutAttempts({id:attempt.id,state:"committed",order_id:orderId,error:null});
}
/** A timeout/3DS/native rollback is not evidence that a provider cannot fund. */
export async function retainPaymentAttempt(scope:MedusaContainer,attemptId:string) {
  const [attempt]=await store(scope).listCheckoutAttempts({id:attemptId},{take:1});
  if(attempt && attempt.state!=="committed")await store(scope).updateCheckoutAttempts({id:attempt.id,error:"Native payment completion interrupted; receipts retained for the same session"});
}
export async function assertPaymentCartMutable(scope:MedusaContainer,cartId:string,sessionId?:string) {
  const attempt=await activePaymentAttempt(scope,cartId);
  if(!attempt)return;
  if(sessionId && attempt.payment_session_id===sessionId && attempt.state==="session_bound")return attempt;
  paymentConflict("A payment authorization is active; reconcile it before changing the cart");
}
export { withCheckoutActor };

export type CompanyPaymentAuthorizationStatus =
  | Readonly<{state:"none";resume_available:false}>
  | Readonly<{
      state:PaymentAttemptState;
      actor_matches:boolean;
      candidate_matches:boolean;
      authority_matches:boolean;
      receipt_providers_available:boolean;
      /** Core binding eligibility only; current extension placement policy still applies. */
      resume_available:boolean;
    }>;
/** Authenticated readonly view for Cart status. No receipts, secrets, actor IDs or
 * opaque attempt keys escape. A GET never changes or compensates an authorization. */
export async function readCompanyPaymentAuthorization(scope:MedusaContainer,actor:CheckoutActor):Promise<CompanyPaymentAuthorizationStatus>{
  const cart=await requireCart(scope,actor.company_id,actor.cart_id,actor.customer_id);
  const attempt=await activePaymentAttempt(scope,cart.id);
  if(!attempt)return {state:"none",resume_available:false};
  const current=await authority(scope,actor);
  const actor_matches=attempt.company_id===actor.company_id && attempt.actor_customer_id===actor.customer_id;
  const candidate_matches=paymentFingerprint(paymentCandidate(cart))===attempt.snapshot_fingerprint;
  const authority_matches=current.digest===attempt.authority_fingerprint;
  const providers=new Set(runtime.extensionRegistry(scope)?.list().filter(extension=>typeof extension.completeCheckout==="function").map(extension=>extension.id));
  const receipt_providers_available=Object.keys(attempt.receipts).every(id=>providers.has(id));
  return {state:attempt.state,actor_matches,candidate_matches,authority_matches,receipt_providers_available,
    resume_available:actor_matches&&candidate_matches&&authority_matches&&receipt_providers_available&&["prepared","session_bound"].includes(attempt.state)};
}
