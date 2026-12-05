import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils";
import { defaultStoreRetrieveOrderFields } from "@medusajs/medusa/api/store/orders/query-config";
import { defaultStoreCartFields } from "@medusajs/medusa/api/store/carts/query-config";
import { refetchCart } from "@medusajs/medusa/api/store/carts/helpers";
import { bankCompleteCartWorkflow } from "../workflows/complete-bank-cart";
export async function completeBankCart(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const id = req.params.id ?? req.params.cart_id;
  const { errors, result, transaction } = await bankCompleteCartWorkflow(
    req.scope,
  ).run({ input: { id }, throwOnError: false });
  if (!transaction.hasFinished())
    throw new MedusaError(
      MedusaError.Types.CONFLICT,
      "Cart is already being completed by another request",
    );
  if (errors?.[0]) {
    const error = errors[0].error as Error & { type?: string };
    const recoverable = [
      MedusaError.Types.PAYMENT_AUTHORIZATION_ERROR,
      MedusaError.Types.PAYMENT_REQUIRES_MORE_ERROR,
    ] as string[];
    if (!error.type || !recoverable.includes(error.type)) throw error;
    return res.status(200).json({
      type: "cart",
      cart: await refetchCart(id, req.scope, defaultStoreCartFields),
      error: { message: error.message, name: error.name, type: error.type },
    });
  }
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY);
  const { data } = await query.graph({
    entity: "order",
    fields: req.queryConfig?.fields ?? defaultStoreRetrieveOrderFields,
    filters: { id: result.id },
  });
  return res.status(200).json({ type: "order", order: data[0] });
}
