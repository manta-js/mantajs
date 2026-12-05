import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";
import {
  createPaymentCollectionForCartWorkflow,
  refreshPaymentCollectionForCartWorkflow,
  createPaymentSessionsWorkflow,
} from "@medusajs/medusa/core-flows";
import { nativeCart, isBankProvider, type BankSettings } from "./bank-transfer";
import { bankProviderData } from "./provider-data";
export async function createBankCartPaymentSession(
  scope: MedusaContainer,
  input: {
    cart_id: string;
    customer_id: string;
    settings?: BankSettings;
    provider_id?: string;
  },
) {
  let cart = await nativeCart(scope, input.cart_id);
  if (cart.customer_id !== input.customer_id)
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Bank cart is not owned by this customer",
    );
  if (cart.completed_at)
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Cart is already completed",
    );
  const providerId = input.provider_id ?? "pp_bank-transfer_bank";
  if (!isBankProvider(providerId))
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "A bank transfer provider is required",
    );
  if (!cart.payment_collection)
    await createPaymentCollectionForCartWorkflow(scope).run({
      input: { cart_id: cart.id },
    });
  else
    await refreshPaymentCollectionForCartWorkflow(scope).run({
      input: { cart_id: cart.id },
    });
  cart = await nativeCart(scope, cart.id);
  const data = await bankProviderData(scope, {
    resource_id: cart.id,
    amount: cart.total,
    currency_code: cart.currency_code,
    settings: input.settings,
  });
  const { result } = await createPaymentSessionsWorkflow(scope).run({
    input: {
      payment_collection_id: cart.payment_collection.id,
      provider_id: providerId,
      customer_id: input.customer_id,
      data,
    },
  });
  return { session: result, cart: await nativeCart(scope, cart.id) };
}
