import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MathBN, MedusaError, Modules } from "@medusajs/framework/utils";
import { createOrderPaymentCollectionWorkflow } from "@medusajs/medusa/core-flows";

function reject(message: string): never {
  throw new MedusaError(MedusaError.Types.CONFLICT, message);
}

export const stripeProvider = "pp_stripe_stripe";

export async function checkNativeProvider(scope: MedusaContainer, draft: any, provider?: string) {
  if (MathBN.eq(draft.total, 0) && !provider) return;
  if (!MathBN.gt(draft.total, 0) || (provider !== "pp_system_default" && provider !== stripeProvider) || !draft.region_id)
    reject("Select an available payment method for this order");
  const { data } = await scope.resolve<any>(ContainerRegistrationKeys.QUERY).graph({
    entity: "region", fields: ["id", "payment_providers.id"], filters: { id: draft.region_id },
  });
  const active = await scope.resolve<any>(Modules.PAYMENT).listPaymentProviders({ id: provider, is_enabled: true });
  if (!active.some((p: any) => p.id === provider) || !data[0]?.payment_providers?.some((p: any) => p.id === provider))
    reject("This payment method is unavailable in your region");
}

export async function createNativePayment(scope: MedusaContainer, draft: any, provider: string) {
  const { data } = await scope.resolve<any>(ContainerRegistrationKeys.QUERY).graph({
    entity: "order", fields: ["id", "payment_collections.id"], filters: { id: draft.id },
  });
  const linked = data[0]?.payment_collections;
  if (!data[0] || linked?.length > 1) reject("Review existing payments before checkout");
  let id = linked?.[0]?.id;
  if (!id) {
    const { result } = await createOrderPaymentCollectionWorkflow(scope).run({
      input: { order_id: draft.id, amount: draft.total },
    });
    id = result[0]?.id;
  }
  if (!id) reject("Could not prepare payment for this order");
  const payment = scope.resolve<any>(Modules.PAYMENT);
  const collection = await payment.retrievePaymentCollection(id, { relations: ["payment_sessions", "payments"] });
  if (collection.payments?.length || collection.payment_sessions?.length ||
      !MathBN.eq(collection.amount, draft.total) || collection.currency_code !== draft.currency_code)
    reject("Review the payment collection before checkout");
  const session = await payment.createPaymentSession(id, {
    provider_id: provider, currency_code: draft.currency_code, amount: draft.total, data: {}, context: {},
  });
  return { payments: [{ session: { id: session.id } }] };
}

/** Only return the secret for the original buyer's bound intent, after
 * verifyDraftAttempt checked the accepted revision and current membership. */
export function stripeHandoff(session: any, attempt: any, draft: any, buyer: string) {
  const claim = attempt.payment_sessions?.[0];
  const secret = session.data?.client_secret;
  if (attempt.state !== "session_bound" || attempt.customer_id !== buyer ||
      attempt.draft_order_id !== draft.id || attempt.payment_sessions?.length !== 1 ||
      !claim?.session_id || claim.session_id !== session.id ||
      claim.payment_collection_id !== session.payment_collection_id ||
      claim.provider_id !== stripeProvider || session.provider_id !== stripeProvider ||
      !MathBN.eq(claim.amount, session.raw_amount ?? session.amount) ||
      !MathBN.eq(claim.amount, draft.raw_total ?? draft.total) ||
      session.currency_code !== draft.currency_code || claim.currency_code !== draft.currency_code ||
      !["pending", "requires_more", "error"].includes(session.status) ||
      typeof secret !== "string" || !secret || !session.data?.id ||
      session.data.metadata?.session_id !== session.id ||
      !secret.startsWith(session.data.id + "_secret_"))
    reject("Unable to resume the original Stripe payment");
  return { id: session.id, data: { client_secret: secret } };
}

export function canFinalizeSession(session: { provider_id: string; status: string }) {
  return session.status === "authorized" ||
    (session.provider_id !== stripeProvider && session.status === "pending_authorization");
}
