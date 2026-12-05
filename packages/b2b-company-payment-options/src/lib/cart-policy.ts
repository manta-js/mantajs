import type {
  MedusaRequest,
  MedusaResponse,
  MedusaNextFunction,
} from "@medusajs/framework/http";
import {
  MedusaError,
  ContainerRegistrationKeys,
} from "@medusajs/framework/utils";
import { requireCart } from "@mantajs/core/workflows";
import { getCart } from "@mantajs/core/lib/context";
import { getBankSettings, isBankProvider } from "./bank-transfer";
import { normalizeStorePath } from "@mantajs/core/lib/policy";
import { assertCartPaymentPolicy, requirePaymentProvider } from "./policy";
export async function cartPaymentPolicy(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
) {
  if (req.method !== "POST") return next();
  const match = normalizeStorePath(req.originalUrl).match(
    /^\/store\/b2b\/companies\/([^/]+)\/carts\/([^/]+)\/(payment-sessions|complete)$/i,
  );
  if (!match) return next();
  const [, companyId, cartId, action] = match;
  const cart = await requireCart(
    req.scope,
    companyId,
    cartId,
    (req as any).auth_context?.actor_id,
  );
  if (action.toLowerCase() === "payment-sessions") {
    if (
      !req.body ||
      typeof req.body !== "object" ||
      typeof (req.body as any).provider_id !== "string"
    )
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "provider_id is required",
      );
    const providerId = (req.body as any).provider_id;
    await requirePaymentProvider(req.scope, companyId, providerId);
    if (isBankProvider(providerId)) {
      const { createBankCartPaymentSession } = await import(
        "@b2b/bank-transfer/lib/cart-payment"
      );
      await createBankCartPaymentSession(req.scope, {
        cart_id: cartId,
        customer_id: (req as any).auth_context.actor_id,
        provider_id: providerId,
        settings: await getBankSettings(req.scope),
      });
      return res.json({ cart: await getCart(req.scope, cartId) });
    }
  } else {
    const bankSession = cart.payment_collection?.payment_sessions?.some(
      (s: any) => isBankProvider(s.provider_id),
    );
    if (!cart.completed_at) await assertCartPaymentPolicy(req.scope, cart);
    if (bankSession) {
      const { companyBankCartWorkflow } = await import(
        "./bank-cart-workflow.js"
      );
      const { result } = await companyBankCartWorkflow(req.scope).run({
        input: {
          company_id: companyId,
          cart_id: cartId,
          customer_id: (req as any).auth_context.actor_id,
        },
      });
      return res.json({ order: await checkoutOrder(req.scope, result.id) });
    }
  }
  return next();
}

async function checkoutOrder(scope: any, id: string) {
  const { data } = await scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "order",
    fields: [
      "id",
      "display_id",
      "status",
      "is_draft_order",
      "currency_code",
      "total",
      "items.*",
    ],
    filters: { id },
  });
  return data[0];
}
