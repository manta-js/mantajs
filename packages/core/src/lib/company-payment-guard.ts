import { validateNativeCheckoutPurchase } from "./extension-runtime";
import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules, MathBN } from "@medusajs/framework/utils";
import { checkoutActor } from "./checkout-actor";
import { core, getCart } from "./context";
import { activePaymentAttempt, assertCompanyPaymentSelection, paymentAttemptBySession, commitPaymentAttempt, PAYMENT_ATTEMPT_CONTEXT, reconcilePaymentAttempt, verifyPaymentAttempt, type PaymentAttempt } from "./company-payment-authorization";
import { paymentConflict, record } from "./company-payment-snapshot";

type NativeMethod = (this: object, ...args: unknown[]) => Promise<unknown>;
type PaymentMethods = Record<string, NativeMethod>;
type Graph = { graph(input: {entity:string;fields:string[];filters:Record<string,unknown>}):Promise<{data:Record<string,unknown>[]}> };
const installed = new WeakSet<object>();
const installedMarker=Symbol.for("@mantajs/core/company-payment-guard/v1");
const providerClaim=Symbol("server-payment-provider-claim");
type ClaimedInput={ [providerClaim]?:string };
/** Medusa's session workflows pass amount's Number projection. It is only an
 * adapter hint: current native Cart/collection raw amounts remain authoritative. */
function canonicalPaymentAmount(cart:Record<string,unknown>,collectionId:string,inputAmount:unknown){
  const collection=record(cart.payment_collection);
  const amount=cart.raw_total;
  if(collection.id!==collectionId || collection.currency_code!==cart.currency_code ||
      amount===undefined || collection.raw_amount===undefined ||
      !MathBN.eq(collection.raw_amount as number,amount as number))
    paymentConflict("Native collection amount or currency does not match the authorized cart");
  const nativeProjection=typeof inputAmount==="number" && typeof collection.amount==="number" && Object.is(inputAmount,collection.amount);
  if(!nativeProjection && !MathBN.eq(inputAmount as number,amount as number))
    paymentConflict("Provider amount or currency does not match the authorized cart");
  return amount;
}
async function collectionCart(scope:MedusaContainer,collectionId:string) {
  const {data}=await scope.resolve<Graph>(ContainerRegistrationKeys.QUERY).graph({entity:"payment_collection",fields:["id","cart.id"],filters:{id:collectionId}});
  const cartId=record(data[0]?.cart).id;
  if(typeof cartId!=="string")return undefined; // Order-only / native personal payment.
  const [binding]=await core(scope).listCartContexts({cart_id:cartId});
  const cart=await getCart(scope,cartId);
  if(!binding){if(cart.metadata?.b2b_context)paymentConflict("Company payment attribution is missing");return undefined;}
  return {cart,binding};
}
async function sessionCollection(scope:MedusaContainer,sessionId:string) {
  const {data}=await scope.resolve<Graph>(ContainerRegistrationKeys.QUERY).graph({entity:"payment_session",fields:["id","payment_collection_id","provider_id","context"],filters:{id:sessionId}});
  return data[0];
}
async function paymentSession(scope:MedusaContainer,paymentId:string) {
  const {data}=await scope.resolve<Graph>(ContainerRegistrationKeys.QUERY).graph({entity:"payment",fields:["id","payment_session_id"],filters:{id:paymentId}});
  return data[0]?.payment_session_id;
}
async function placedCompanyOrder(scope:MedusaContainer,cartId:string,companyId:string){
  const {data}=await scope.resolve<Graph>(ContainerRegistrationKeys.QUERY).graph({entity:"order_cart",fields:["order_id","cart_id"],filters:{cart_id:cartId}});
  const orderId=data[0]?.order_id;if(typeof orderId!=="string")return undefined;
  const [context]=await core(scope).listOrderContexts({order_id:orderId,company_id:companyId},{take:1});
  return context?{orderId,context}:undefined;
}
async function checkedSession(scope:MedusaContainer,sessionId:string):Promise<PaymentAttempt|undefined> {
  const session=await sessionCollection(scope,sessionId);
  if(!session || typeof session.payment_collection_id!=="string")return undefined;
  const linked=await collectionCart(scope,session.payment_collection_id);
  if(!linked)return undefined;
  const stored=await paymentAttemptBySession(scope,linked.cart.id,sessionId);
  const attempt=stored??await activePaymentAttempt(scope,linked.cart.id);
  const placed=await placedCompanyOrder(scope,linked.cart.id,linked.binding.company_id);
  if(!attempt){
    if(placed)return undefined; // Historical Company/Bank order: settlement only.
    paymentConflict("Company payment requires a durable authorization before the provider");
  }
  if(attempt.company_id!==linked.binding.company_id)return reconcilePaymentAttempt(scope,attempt,"Payment Company attribution changed; reconcile the original placement");
  // Native persists context before calling its provider. It permits an early
  // verified callback to bind the server receipt even before createSession returns.
  if(!attempt.payment_session_id && attempt.state==="provider_pending" && record(session.context)[PAYMENT_ATTEMPT_CONTEXT]===attempt.id && session.provider_id===attempt.provider_id){
    if(!await core(scope).bindCheckoutAttemptSession(attempt.id,sessionId))paymentConflict("Native session binding raced another payment outcome");
    attempt.payment_session_id=sessionId;attempt.state="session_bound";
  }
  if(attempt.payment_session_id!==sessionId || attempt.payment_collection_id!==session.payment_collection_id || attempt.provider_id!==session.provider_id)
    return reconcilePaymentAttempt(scope,attempt,"Native session does not match the authorized payment attempt");
  if(attempt.state==="committed" && (!placed || placed.orderId!==attempt.order_id))return reconcilePaymentAttempt(scope,attempt,"Committed payment no longer has its native Company order attribution");
  if(placed && attempt.state!=="committed"){
    if(placed.context.placed_by_actor_type!=="customer" || placed.context.placed_by_actor_id!==attempt.actor_customer_id)
      return reconcilePaymentAttempt(scope,attempt,"Existing order attribution does not match the authorized Customer");
    // The effect already exists. Finish initial receipts, independent of a
    // later role/policy change; never prepare another reservation here.
    await commitPaymentAttempt(scope,attempt.id,placed.orderId);
    attempt.state="committed";attempt.order_id=placed.orderId;
  }
  if(attempt.state!=="committed") {
    await verifyPaymentAttempt(scope,attempt,linked.cart);
    try { await validateNativeCheckoutPurchase(scope,linked.cart); }
    catch { return reconcilePaymentAttempt(scope,attempt,"Current placement authorization changed; retain the initial receipt"); }
  }
  return attempt;
}
/** Installs once on the native module instance; every wrapper preserves its receiver.
 * Loader installation covers workflows and webhooks, not only Company HTTP routes. */
export function installCompanyPaymentGuard(scope:MedusaContainer):void {
  if(!scope.hasRegistration(Modules.PAYMENT))return;
  const payment=scope.resolve<object>(Modules.PAYMENT);
  const currentCreate=Reflect.get(payment,"createPaymentSession");
  if(installed.has(payment) || Reflect.get(payment,installedMarker)===true || (typeof currentCreate==="function" && Reflect.get(currentCreate,installedMarker)===true))return;
  const methods=payment as PaymentMethods;
  const wrap=(name:string,guard:(args:unknown[])=>Promise<unknown[]>,after?:(result:unknown,args:unknown[])=>Promise<void>)=>{
    const original=methods[name];if(typeof original!=="function")return;
    methods[name]=async function(...args:unknown[]){
      const checked=await guard(args);
      try{const result=await original.apply(this,checked);await after?.(result,checked);return result;}
      catch(error){
        if(name==="createPaymentSession"){
          const attemptId=(checked[1] as ClaimedInput|undefined)?.[providerClaim];
          if(typeof attemptId==="string")await core(scope).markCheckoutAttemptAmbiguous(attemptId);
        }
        throw error;
      }
    };
  };
  wrap("createPaymentSession",async args=>{
    const [collectionId]=args;if(typeof collectionId!=="string")return args;
    const linked=await collectionCart(scope,collectionId);if(!linked)return args;
    const placed=await placedCompanyOrder(scope,linked.cart.id,linked.binding.company_id);
    if(placed){
      const pending=await activePaymentAttempt(scope,linked.cart.id);
      if(pending){
        if(placed.context.placed_by_actor_type!=="customer" || placed.context.placed_by_actor_id!==pending.actor_customer_id)
          return reconcilePaymentAttempt(scope,pending,"Existing order attribution does not match the authorized Customer");
        await commitPaymentAttempt(scope,pending.id,placed.orderId);
      }
      return args; // Merchant order payment, not a new Customer placement.
    }
    const actor=checkoutActor(linked.cart.id,linked.binding.company_id);
    if(!actor)paymentConflict("Company provider creation requires an authenticated Buyer and durable preparation");
    const attempt=await activePaymentAttempt(scope,linked.cart.id);
    if(!attempt || attempt.state!=="prepared")paymentConflict("Company provider creation requires a prepared payment authorization");
    await verifyPaymentAttempt(scope,attempt,linked.cart,actor);
    try { await validateNativeCheckoutPurchase(scope,linked.cart); }
    catch { return reconcilePaymentAttempt(scope,attempt,"Current placement policy changed before provider creation; authorization retained"); }
    const input=record(args[1]);
    if(attempt.provider_id!==input.provider_id || attempt.payment_collection_id!==collectionId)paymentConflict("Provider does not match the prepared authorization");
    if(input.currency_code!==linked.cart.currency_code)paymentConflict("Provider amount or currency does not match the authorized cart");
    const amount=canonicalPaymentAmount(linked.cart,collectionId,input.amount);
    await assertCompanyPaymentSelection(scope,linked.cart,attempt.provider_id);
    if(!await core(scope).claimCheckoutAttemptForProvider(attempt.id))paymentConflict("Provider invocation already claimed; reconcile its outcome");
    return [collectionId,{...input,amount,[providerClaim]:attempt.id,context:{...record(input.context),[PAYMENT_ATTEMPT_CONTEXT]:attempt.id,idempotency_key:attempt.idempotency_key}},...args.slice(2)];
  },async(result,args)=>{
    const attemptId=(args[1] as ClaimedInput|undefined)?.[providerClaim];
    if(typeof attemptId!=="string")return;
    const sessionId=record(result).id;if(typeof sessionId!=="string")paymentConflict("Native provider did not return a session identity");
    if(!await core(scope).bindCheckoutAttemptSession(attemptId,sessionId))paymentConflict("Native session binding requires reconciliation");
  });
  wrap("authorizePaymentSession",async args=>{
    const attempt=typeof args[0]==="string"?await checkedSession(scope,args[0]):undefined;
    return attempt?[args[0],{...record(args[1]),idempotency_key:`${attempt.idempotency_key}:authorize`},...args.slice(2)]:args;
  });
  wrap("capturePayment",async args=>{
    const id=record(args[0]).payment_id;
    if(typeof id==="string"){const sessionId=await paymentSession(scope,id);if(typeof sessionId==="string")await checkedSession(scope,sessionId);}
    return args;
  });
  wrap("updatePaymentSession",async args=>{
    const data=record(args[0]);if(typeof data.id!=="string")return args;
    const attempt=await checkedSession(scope,data.id);if(!attempt)return args;
    const cart=await getCart(scope,attempt.cart_id);
    if(data.currency_code!==undefined && data.currency_code!==cart.currency_code)
      return reconcilePaymentAttempt(scope,attempt,"A native payment update changed the authorized amount or currency");
    if(data.amount===undefined)return args;
    let amount:unknown;
    try { amount=canonicalPaymentAmount(cart,attempt.payment_collection_id!,data.amount); }
    catch { return reconcilePaymentAttempt(scope,attempt,"A native payment update changed the authorized amount or currency"); }
    return [{...data,amount},...args.slice(1)];
  });
  wrap("deletePaymentSession",async args=>{
    const attempt=typeof args[0]==="string"?await checkedSession(scope,args[0]):undefined;
    if(attempt && attempt.state!=="committed")paymentConflict("Do not delete a potentially fundable Company session; reconcile the provider first");
    return args;
  });
  if(typeof methods.createPaymentSession==="function")Object.defineProperty(methods.createPaymentSession,installedMarker,{value:true,enumerable:false,configurable:false});
  Object.defineProperty(payment,installedMarker,{value:true,enumerable:false,configurable:false});
  installed.add(payment);
}
