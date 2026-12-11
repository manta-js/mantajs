import { MedusaError } from "@medusajs/framework/utils";
import type { CheckoutRecord } from "./checkout-flow";

export type CancellationReceipt = {
  checkout_id: string;
  account_id: string;
  generation: number;
  cancel_generation: number;
  ledger_receipt_id: string;
};
export type CancellationPort = {
  find(id: string): Promise<CheckoutRecord | null>;
  save(row: CheckoutRecord): Promise<void>;
  credit(input: { account_id: string; amount: number; order_id: string; ledger_key: string }): Promise<{ receipt_id: string }>;
  reverse(input: { account_id: string; receipt_id: string }): Promise<void>;
};
const receiptOf = (row: CheckoutRecord): CancellationReceipt => ({
  checkout_id: row.id, account_id: row.account_id, generation: row.generation,
  cancel_generation: row.cancel_generation ?? 0, ledger_receipt_id: row.cancel_receipt_id!,
});

/** Runs under the account lock. Refunds only the debit of a completed own checkout. */
export async function cancelCompletedCheckoutFlow(port: CancellationPort, input: { checkout_id: string; order_id: string }): Promise<CancellationReceipt | undefined> {
  const row = await port.find(input.checkout_id);
  if (!row || row.state !== "completed" || row.order_id !== input.order_id) return;
  if (row.cancel_receipt_id) return receiptOf(row);
  const cancel_generation = (row.cancel_generation ?? 0) + 1;
  const result = await port.credit({ account_id: row.account_id, amount: row.amount, order_id: input.order_id,
    ledger_key: `cancel:${input.order_id}:${row.generation}:${row.id}:c${cancel_generation}` });
  const updated = { ...row, cancel_generation, cancel_receipt_id: result.receipt_id };
  await port.save(updated);
  return receiptOf(updated);
}

/** Reverses only this cancellation attempt; a stale rollback cannot undo a later one. */
export async function compensateCancelledCheckoutFlow(port: CancellationPort, receipt: CancellationReceipt): Promise<void> {
  if (!receipt || typeof receipt.checkout_id !== "string")
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invalid company credit cancellation receipt");
  const row = await port.find(receipt.checkout_id);
  if (!row || row.account_id !== receipt.account_id || row.generation !== receipt.generation ||
    row.cancel_generation !== receipt.cancel_generation || row.cancel_receipt_id !== receipt.ledger_receipt_id) return;
  await port.reverse({ account_id: row.account_id, receipt_id: receipt.ledger_receipt_id });
  await port.save({ ...row, cancel_receipt_id: null });
}
