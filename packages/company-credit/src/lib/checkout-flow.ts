import { createHash } from "node:crypto";
import { MathBN, MedusaError } from "@medusajs/framework/utils";
import { COMPANY_CREDIT_REFERENCE } from "./cart-credit";

export type CheckoutState = "prepared" | "completed" | "compensated";

/** One checkout of one Core idempotency key; `generation` grows after each compensation. */
export type CheckoutRecord = {
  id: string;
  request_hash: string;
  account_id: string;
  cart_id: string;
  amount: number;
  generation: number;
  state: CheckoutState;
  hold_id: string;
  hold_receipt_id: string;
  consume_receipt_id: string | null;
  order_id: string | null;
  cancel_receipt_id?: string | null;
  cancel_generation?: number;
};

/** Receipt handed to Core; JSON only. Core gives it back to complete/compensate. */
export type CompanyCreditCheckoutReceipt = {
  checkout_id: string;
  account_id: string;
  generation: number;
  hold_id: string;
  hold_receipt_id: string;
  amount: number;
  cart_id: string;
};

/**
 * Ledger and storage used by the flow. The module service implements it inside
 * one transaction holding the account row lock.
 */
export interface CheckoutLedgerPort {
  find(id: string): Promise<CheckoutRecord | null>;
  save(record: CheckoutRecord): Promise<void>;
  /** Idempotent per `ledger_key`. */
  hold(input: { account_id: string; cart_id: string; amount: number; ledger_key: string }): Promise<{
    hold_id: string;
    receipt_id: string;
  }>;
  /** Idempotent per `ledger_key`. */
  consume(input: { account_id: string; hold_id: string; order_id: string; amount: number; ledger_key: string }): Promise<{
    receipt_id: string;
  }>;
  /** No-op when unknown or already reversed. */
  reverse(input: { account_id: string; receipt_id: string }): Promise<void>;
}

export type PrepareRequest = {
  checkout_id: string;
  account_id: string;
  cart_id: string;
  amount: number;
  /** False when the feature is off: only an already prepared checkout may continue. */
  allow_fresh: boolean;
};

const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const refuse = (message: string): never => {
  throw new MedusaError(MedusaError.Types.NOT_ALLOWED, message);
};
const conflict = (message: string): never => {
  throw new MedusaError(MedusaError.Types.CONFLICT, message);
};

export const checkoutIdFor = (extensionId: string, idempotencyKey: string) =>
  `ccchk_${hash([extensionId, idempotencyKey]).slice(0, 40)}`;

export const checkoutLedgerKey = (checkoutId: string, generation: number) => `checkout:${checkoutId}:g${generation}`;

const requestHash = (input: Pick<PrepareRequest, "account_id" | "cart_id" | "amount">) =>
  hash([input.account_id, input.cart_id, MathBN.convert(input.amount).toString()]);

export const receiptOf = (record: CheckoutRecord): CompanyCreditCheckoutReceipt => ({
  checkout_id: record.id,
  account_id: record.account_id,
  generation: record.generation,
  hold_id: record.hold_id,
  hold_receipt_id: record.hold_receipt_id,
  amount: record.amount,
  cart_id: record.cart_id,
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Core hands receipts back as opaque JSON: check the shape, never trust the content. */
export const parseCheckoutReceipt = (value: unknown): CompanyCreditCheckoutReceipt => {
  if (!isRecord(value)) return refuse("Invalid company credit checkout receipt");
  const { checkout_id, account_id, generation, hold_id, hold_receipt_id, amount, cart_id } = value;
  if (
    typeof checkout_id !== "string" ||
    typeof account_id !== "string" ||
    typeof hold_id !== "string" ||
    typeof hold_receipt_id !== "string" ||
    typeof cart_id !== "string" ||
    typeof generation !== "number" ||
    !Number.isInteger(generation) ||
    generation < 1 ||
    typeof amount !== "number" ||
    !Number.isFinite(amount)
  )
    return refuse("Invalid company credit checkout receipt");
  return { checkout_id, account_id, generation, hold_id, hold_receipt_id, amount, cart_id };
};

/** The stored checkout is the truth; the receipt only names it. */
const sameHold = (record: CheckoutRecord, receipt: CompanyCreditCheckoutReceipt) =>
  record.account_id === receipt.account_id &&
  record.hold_id === receipt.hold_id &&
  record.hold_receipt_id === receipt.hold_receipt_id &&
  record.cart_id === receipt.cart_id;

/**
 * Put-if-absent by checkout id. A prepared or completed checkout with the same
 * request replays unchanged. A compensated one, or a prepared one whose request
 * changed, gets a new generation and a new hold.
 */
export const prepareCheckoutFlow = async (
  port: CheckoutLedgerPort,
  request: PrepareRequest,
): Promise<CompanyCreditCheckoutReceipt> => {
  const request_hash = requestHash(request);
  const existing = await port.find(request.checkout_id);
  if (existing && existing.state !== "compensated" && existing.request_hash === request_hash) return receiptOf(existing);
  if (existing?.state === "completed") return conflict("Company credit for this checkout was already settled");
  if (!existing && !request.allow_fresh) return refuse("Company credit is disabled");
  if (existing?.state === "prepared")
    await port.reverse({ account_id: existing.account_id, receipt_id: existing.hold_receipt_id });
  const generation = existing ? existing.generation + 1 : 1;
  const hold = await port.hold({
    account_id: request.account_id,
    cart_id: request.cart_id,
    amount: request.amount,
    ledger_key: checkoutLedgerKey(request.checkout_id, generation),
  });
  const record: CheckoutRecord = {
    id: request.checkout_id,
    request_hash,
    account_id: request.account_id,
    cart_id: request.cart_id,
    amount: request.amount,
    generation,
    state: "prepared",
    hold_id: hold.hold_id,
    hold_receipt_id: hold.receipt_id,
    consume_receipt_id: null,
    order_id: null,
  };
  await port.save(record);
  return receiptOf(record);
};

/** Converts the hold of the exact generation into a debit for one order. */
export const completeCheckoutFlow = async (
  port: CheckoutLedgerPort,
  input: { receipt: unknown; order_id: string },
) => {
  const receipt = parseCheckoutReceipt(input.receipt);
  if (!input.order_id) return refuse("Company credit completion requires an order");
  const record = await port.find(receipt.checkout_id);
  if (!record) return conflict("Company credit checkout was not found");
  if (record.generation !== receipt.generation) return conflict("Company credit checkout generation is stale");
  if (!sameHold(record, receipt)) return conflict("Company credit receipt does not match its checkout");
  if (record.state === "compensated") return conflict("Company credit checkout was compensated");
  if (record.state === "completed") {
    if (record.order_id === input.order_id) return;
    return conflict("Company credit checkout was settled for another order");
  }
  const consumed = await port.consume({
    account_id: record.account_id,
    hold_id: record.hold_id,
    order_id: input.order_id,
    amount: record.amount,
    ledger_key: checkoutLedgerKey(record.id, record.generation),
  });
  await port.save({ ...record, state: "completed", consume_receipt_id: consumed.receipt_id, order_id: input.order_id });
};

/**
 * Undoes the exact generation named by the receipt: the debit first (it
 * depends on the hold), then the hold. Unknown, stale or already compensated
 * receipts are no-ops, so a newer generation is never released.
 */
export const compensateCheckoutFlow = async (port: CheckoutLedgerPort, input: { receipt: unknown }) => {
  const receipt = parseCheckoutReceipt(input.receipt);
  const record = await port.find(receipt.checkout_id);
  if (!record || record.generation !== receipt.generation || !sameHold(record, receipt)) return;
  if (record.state === "compensated" || record.cancel_receipt_id) return;
  if (record.state === "completed" && record.consume_receipt_id)
    await port.reverse({ account_id: record.account_id, receipt_id: record.consume_receipt_id });
  await port.reverse({ account_id: record.account_id, receipt_id: record.hold_receipt_id });
  await port.save({ ...record, state: "compensated" });
};

// ------------------------------------------------------------ prepare validation

export type CheckoutCreditLine = { id: string; reference: string | null; reference_id: string | null; amount: number };
export type PrepareValidationInput = {
  company_id: string | null;
  currency_code: string | null;
  cart_id: string | null;
  /** Native cart total, already net of every credit line. */
  total: number | null;
  credit_lines: readonly CheckoutCreditLine[];
};
export type CheckoutAccount = { id: string; company_id: string; currency_code: string };

const own = (lines: readonly CheckoutCreditLine[]) => lines.filter((line) => line?.reference === COMPANY_CREDIT_REFERENCE);

/** Account named by the single own line, or null without one. Foreign lines are ignored. */
export const checkoutAccountIdOf = (lines: readonly CheckoutCreditLine[]) => {
  const mine = own(lines);
  return mine.length === 1 && typeof mine[0].reference_id === "string" ? mine[0].reference_id : null;
};

const settle = (detail: string): never => refuse(`Company credit cannot settle this cart: ${detail}`);

/**
 * Fail-closed check of this plugin's own credit line before any hold. Returns
 * null without an own line (no receipt). Metadata is never read.
 */
export const validatePrepareInput = (input: PrepareValidationInput, account: CheckoutAccount | null) => {
  const mine = own(input.credit_lines);
  if (!mine.length) return null;
  if (mine.length !== 1) return settle("more than one company credit line");
  const [line] = mine;
  if (!input.company_id) return settle("no company");
  if (!input.cart_id) return settle("no cart");
  if (!line.reference_id) return settle("credit line has no account");
  if (!account || account.id !== line.reference_id) return settle("credit account not found");
  if (account.company_id !== input.company_id) return settle("credit account belongs to another company");
  if (!input.currency_code || account.currency_code !== input.currency_code.toLowerCase()) return settle("currency mismatch");
  const amount = line.amount;
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) return settle("credit amount must be positive");
  if (typeof input.total !== "number" || !Number.isFinite(input.total)) return settle("cart total is unavailable");
  // Amount due before this line: max(total + line, 0). The line may not exceed it.
  const due = MathBN.max(MathBN.add(input.total, amount), 0);
  if (MathBN.gt(amount, due)) return settle("credit exceeds the amount due");
  return { account_id: account.id, cart_id: input.cart_id, amount };
};
