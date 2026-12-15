import type { BigNumberInput, MedusaContainer } from "@medusajs/framework/types";
import { BigNumber, MathBN, MedusaError } from "@medusajs/framework/utils";
import { paymentConflict, record } from "./company-payment-snapshot";

export const PAYMENT_PROVIDER_DATA = "b2bPaymentProviderData";
export type PaymentProviderDataInput = Readonly<{
  provider_id: string; cart_id: string; payment_collection_id: string;
  customer_id: string; company_id: string; amount: string; currency_code: string;
}>;
export interface PaymentProviderData {
  prepareProviderData(input: PaymentProviderDataInput): Promise<Record<string, unknown> | undefined>;
}
/** Medusa's session workflows pass amount's Number projection. It is only an
 * adapter hint: current native Cart/collection raw amounts remain authoritative. */
export function canonicalPaymentAmount(cart:Record<string,unknown>,collectionId:string,inputAmount:unknown){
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

export function canonicalPaymentAmountString(amount: unknown): string {
  return new BigNumber(amount as BigNumberInput).toString();
}

/** Resolve from the workflow's current scope, never a singleton payment-module
 * wrapper captured during bootstrap. The optional host reads/signs server data;
 * it cannot replace the verified actor, selection, amount or currency. */
export async function preparePaymentProviderData(scope: MedusaContainer, input: PaymentProviderDataInput, buyerData?: Record<string, unknown>): Promise<Record<string, unknown> | undefined> {
  if (!scope.hasRegistration(PAYMENT_PROVIDER_DATA)) return buyerData;
  const hook = scope.resolve<PaymentProviderData>(PAYMENT_PROVIDER_DATA);
  if (!hook || typeof hook.prepareProviderData !== "function")
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "Payment provider data hook is invalid");
  const trusted = await hook.prepareProviderData(Object.freeze({...input}));
  if (trusted === undefined) return buyerData;
  if (!trusted || typeof trusted !== "object" || Array.isArray(trusted))
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "Payment provider data must be an object");
  return {...record(buyerData), ...trusted};
}
