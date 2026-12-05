import { createHmac, timingSafeEqual } from "node:crypto";
import { MedusaError } from "@medusajs/framework/utils";
export type BankContext = {
  resource_id: string;
  amount: string;
  currency_code: string;
  instructions: string;
  signature: string;
};
const body = (c: Omit<BankContext, "signature">) =>
  JSON.stringify([
    "medusa-bank-transfer-v1",
    c.resource_id,
    c.amount,
    c.currency_code,
    c.instructions,
  ]);
export function signBankContext(
  input: Omit<BankContext, "signature">,
  secret: string,
): BankContext {
  if (secret.length < 32)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Bank context signing secret must contain at least 32 characters",
    );
  return {
    ...input,
    signature: createHmac("sha256", secret).update(body(input)).digest("hex"),
  };
}
export function verifyBankContext(value: unknown, secret: string): BankContext {
  if (!value || typeof value !== "object")
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Invalid bank context signature",
    );
  const v = value as Record<string, unknown>;
  for (const k of [
    "resource_id",
    "amount",
    "currency_code",
    "instructions",
    "signature",
  ])
    if (typeof v[k] !== "string")
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Invalid bank context signature",
      );
  const c = v as BankContext,
    expected = signBankContext(c, secret).signature;
  if (
    !/^[a-f0-9]{64}$/.test(c.signature) ||
    !timingSafeEqual(
      Buffer.from(c.signature, "hex"),
      Buffer.from(expected, "hex"),
    )
  )
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Invalid bank context signature",
    );
  return {
    resource_id: c.resource_id,
    amount: c.amount,
    currency_code: c.currency_code,
    instructions: c.instructions,
    signature: c.signature,
  };
}
