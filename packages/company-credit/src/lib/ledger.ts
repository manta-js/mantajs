import { createHash } from "node:crypto";
import { MathBN, MedusaError } from "@medusajs/framework/utils";
import { assertLedgerEntries, type LedgerEntryInput, type LedgerType } from "./validation";

export const INSUFFICIENT_CREDIT = "insufficient_company_credit";

/** Effect of each journal entry on the available balance. */
export const BALANCE_DIRECTION: Record<LedgerType, 1 | -1> = {
  credit: 1,
  hold_release: 1,
  debit: -1,
  hold: -1,
};

export type Amount = number | string | { toString(): string };
export const toNumber = (value: Amount | null | undefined) => MathBN.convert((value ?? 0) as any).toNumber();

export const ledgerDelta = (entries: Pick<LedgerEntryInput, "type" | "amount">[]) =>
  entries.reduce((sum, entry) => MathBN.add(sum, MathBN.mult(entry.amount, BALANCE_DIRECTION[entry.type])), MathBN.convert(0));

/**
 * Returns the available balance after the request. Only the final balance is
 * checked, so a consume (debit + hold_release of the same hold) stays neutral.
 */
export const applyLedgerEntries = (balance: Amount, entries: Pick<LedgerEntryInput, "type" | "amount">[]) => {
  assertLedgerEntries(entries as LedgerEntryInput[]);
  const next = MathBN.add(balance as any, ledgerDelta(entries));
  if (MathBN.lt(next, 0))
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Insufficient company credit", INSUFFICIENT_CREDIT);
  return next.toNumber();
};

type JournalRow = { id: string; type: LedgerType; amount: Amount; hold_id?: string | null };

/** Remaining amount of each hold, keyed by the exact hold transaction id. */
export const activeHolds = (transactions: JournalRow[]) => {
  const remaining = new Map<string, ReturnType<typeof MathBN.convert>>();
  for (const row of transactions) if (row.type === "hold") remaining.set(row.id, MathBN.convert(row.amount as any));
  for (const row of transactions) {
    if (row.type !== "hold_release" || !row.hold_id) continue;
    const current = remaining.get(row.hold_id);
    if (current) remaining.set(row.hold_id, MathBN.sub(current, row.amount as any));
  }
  const active = new Map<string, number>();
  for (const [id, amount] of remaining) if (MathBN.gt(amount, 0)) active.set(id, amount.toNumber());
  return active;
};

export const receiptIdFor = (idempotencyKey: string) =>
  `cclr_${createHash("sha256").update(idempotencyKey).digest("hex")}`;

export type LedgerRequest = {
  account_id?: string;
  currency_code: string;
  expected_balance?: number;
  entries: LedgerEntryInput[];
};

/** Binds a replay key to the account, currency, amounts, references and exact hold. */
export const ledgerRequestHash = (request: LedgerRequest) =>
  createHash("sha256")
    .update(
      JSON.stringify([
        request.account_id ?? null,
        request.currency_code,
        request.expected_balance ?? null,
        request.entries.map((entry) => [
          entry.type,
          MathBN.convert(entry.amount).toString(),
          entry.description ?? null,
          entry.reference_type ?? null,
          entry.reference_id ?? null,
          entry.hold_id ?? null,
          entry.created_by ?? null,
        ]),
      ]),
    )
    .digest("hex");
