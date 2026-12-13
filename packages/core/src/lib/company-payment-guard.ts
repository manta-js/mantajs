import { validateNativeCheckoutPurchase } from "./extension-runtime";
import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules, MathBN } from "@medusajs/framework/utils";
import { checkoutActor } from "./checkout-actor";
import { core, getCart } from "./context";
import { activePaymentAttempt, paymentAttemptBySession, PAYMENT_ATTEMPT_CONTEXT, reconcilePaymentAttempt, verifyPaymentAttempt, type PaymentAttempt } from "./company-payment-authorization";
import { paymentConflict, record } from "./company-payment-snapshot";

type NativeMethod = (this: object, ...args: unknown[]) => Promise<unknown>;
type PaymentMethods = Record<string, NativeMethod>;
type Graph = { graph(input: {entity:string;fields:string[];filters:Record<string,unknown>}):Promise<{data:Record<string,unknown>[]}> };
const installed = new WeakSet<object>();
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
async function checkedSession(scope:MedusaContainer,sessionId:string):Promise<PaymentAttempt|undefined> {
  const session=await sessionCollection(scope,sessionId);
  if(!session || typeof session.payment_collection_id!=="string")return undefined;
  const linked=await collectionCart(scope,session.payment_collection_id);
  if(!linked)return undefined;
  const stored=await paymentAttemptBySession(scope,linked.cart.id,sessionId);
  const attempt=stored??await activePaymentAttempt(scope,linked.cart.id);
  if(!attempt)paymentConflict("Company payment requires a durable authorization before the provider");
  // Native persists context before calling its provider. It permits an early
  // verified callback to bind the server receipt even before createSession returns.
  if(!attempt.payment_session_id && attempt.state==="provider_pending" && record(session.context)[PAYMENT_ATTEMPT_CONTEXT]===attempt.id && session.provider_id===attempt.provider_id){
    if(!await core(scope).bindCheckoutAttemptSession(attempt.id,sessionId))paymentConflict("Native session binding raced another payment outcome");
    attempt.payment_session_id=sessionId;attempt.state="session_bound";
  }
  if(attempt.payment_session_id!==sessionId || attempt.payment_collection_id!==session.payment_collection_id || attempt.provider_id!==session.provider_id)
    return reconcilePaymentAttempt(scope,attempt,"Native session does not match the authorized payment attempt");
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
  if(installed.has(payment))return;
  const methods=payment as PaymentMethods;
  const wrap=(name:string,guard:(args:unknown[])=>Promise<unknown[]>,after?:(result:unknown,args:unknown[])=>Promise<void>)=>{
    const original=methods[name];if(typeof original!=="function")return;
    methods[name]=async function(...args:unknown[]){
      const checked=await guard(args);
      try{const result=await original.apply(this,checked);await after?.(result,checked);return result;}
      catch(error){
        if(name==="createPaymentSession"){
          const input=record(checked[1]),attemptId=record(input.context)[PAYMENT_ATTEMPT_CONTEXT];
          if(typeof attemptId==="string")await core(scope).markCheckoutAttemptAmbiguous(attemptId);
        }
        throw error;
      }
    };
  };
  wrap("createPaymentSession",async args=>{
    const [collectionId]=args;if(typeof collectionId!=="string")return args;
    const linked=await collectionCart(scope,collectionId);if(!linked)return args;
    const actor=checkoutActor(linked.cart.id,linked.binding.company_id);
    if(!actor)paymentConflict("Company provider creation requires an authenticated Buyer and durable preparation");
    const attempt=await activePaymentAttempt(scope,linked.cart.id);
    if(!attempt || attempt.state!=="prepared")paymentConflict("Company provider creation requires a prepared payment authorization");
    await verifyPaymentAttempt(scope,attempt,linked.cart,actor);
    try { await validateNativeCheckoutPurchase(scope,linked.cart); }
    catch { return reconcilePaymentAttempt(scope,attempt,"Current placement policy changed before provider creation; authorization retained"); }
    const input=record(args[1]);
    if(attempt.provider_id!==input.provider_id || attempt.payment_collection_id!==collectionId)paymentConflict("Provider does not match the prepared authorization");
    if(!MathBN.eq(input.amount as number,linked.cart.total) || input.currency_code!==linked.cart.currency_code)paymentConflict("Provider amount or currency does not match the authorized cart");
    if(!await core(scope).claimCheckoutAttemptForProvider(attempt.id))paymentConflict("Provider invocation already claimed; reconcile its outcome");
    return [collectionId,{...input,context:{...record(input.context),[PAYMENT_ATTEMPT_CONTEXT]:attempt.id,idempotency_key:attempt.idempotency_key}},...args.slice(2)];
  },async(result,args)=>{
    const attemptId=record(record(args[1]).context)[PAYMENT_ATTEMPT_CONTEXT];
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
    if((data.amount!==undefined && String(data.amount)!==String(cart.total)) || (data.currency_code!==undefined && data.currency_code!==cart.currency_code))
      return reconcilePaymentAttempt(scope,attempt,"A native payment update changed the authorized amount or currency");
    return args;
  });
  wrap("deletePaymentSession",async args=>{
    if(typeof args[0]==="string" && await checkedSession(scope,args[0]))paymentConflict("Do not delete a potentially fundable Company session; reconcile the provider first");
    return args;
  });
  installed.add(payment);
}
