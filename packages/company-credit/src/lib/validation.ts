import { MedusaError } from "@medusajs/framework/utils";

export const LEDGER_TYPES = ["credit", "debit", "hold", "hold_release"] as const;
export type LedgerType = (typeof LEDGER_TYPES)[number];
export const MANUAL_TYPES = ["credit", "debit"] as const;
export type ManualType = (typeof MANUAL_TYPES)[number];

export type LedgerEntryInput = {
  type: LedgerType;
  amount: number;
  description?: string | null;
  reference_type?: string | null;
  reference_id?: string | null;
  hold_id?: string | null;
  created_by?: string | null;
};

const invalid = (message: string): never => {
  throw new MedusaError(MedusaError.Types.INVALID_DATA, message);
};

const record = (body: unknown, allowed: readonly string[]) => {
  if (!body || typeof body !== "object" || Array.isArray(body)) invalid("Body must be an object");
  const value = body as Record<string, unknown>;
  for (const key of Object.keys(value))
    if (!allowed.includes(key)) invalid(`Unknown field: ${key}`);
  return value;
};

const identifier = (value: unknown, field: string) => {
  if (typeof value !== "string" || !value.trim() || value.length > 255)
    invalid(`${field} must be a non-empty string`);
  return (value as string).trim();
};

const optionalText = (value: unknown, field: string, max = 1000) => {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string" || value.length > max) invalid(`${field} must be a string up to ${max} characters`);
  return (value as string).trim() || undefined;
};

const finite = (value: unknown, field: string) => {
  if (typeof value !== "number" || !Number.isFinite(value)) invalid(`${field} must be a finite number`);
  return value as number;
};

export const assertPositiveAmount = (value: unknown, field = "amount") => {
  const amount = finite(value, field);
  if (amount <= 0) invalid(`${field} must be positive`);
  return amount;
};

export const normalizeCurrency = (value: unknown) => {
  if (typeof value !== "string" || !/^[a-zA-Z]{3}$/.test(value))
    invalid("currency_code must be a three-letter ISO currency code");
  return (value as string).toLowerCase();
};

const metadata = (value: unknown) => {
  if (value === undefined || value === null) return null;
  if (typeof value !== "object" || Array.isArray(value)) invalid("metadata must be an object");
  return value as Record<string, unknown>;
};

/** `initial_balance` is accepted as an alias of `opening_balance` (admin form). */
export const parseOpenAccountInput = (body: unknown) => {
  const value = record(body, ["company_id", "currency_code", "opening_balance", "initial_balance", "metadata"]);
  if (value.opening_balance !== undefined && value.initial_balance !== undefined)
    invalid("Send opening_balance only once");
  const raw = value.opening_balance !== undefined ? value.opening_balance : (value.initial_balance ?? 0);
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < 0)
    invalid("opening_balance must be a finite nonnegative number");
  return {
    company_id: identifier(value.company_id, "company_id"),
    currency_code: normalizeCurrency(value.currency_code),
    opening_balance: raw as number,
    metadata: metadata(value.metadata),
  };
};

export const parseAccountUpdateInput = (body: unknown) => {
  // Company and currency are immutable once the account exists.
  const value = record(body, ["metadata", "expected_balance"]);
  const result: { metadata?: Record<string, unknown> | null; expected_balance?: number } = {};
  if (value.metadata !== undefined) result.metadata = metadata(value.metadata);
  if (value.expected_balance !== undefined) result.expected_balance = finite(value.expected_balance, "expected_balance");
  if (!Object.keys(result).some((key) => key !== "expected_balance")) invalid("Nothing to update");
  return result;
};

export const parseManualTransactionInput = (body: unknown) => {
  const value = record(body, ["type", "amount", "expected_balance", "idempotency_key", "description"]);
  if (!MANUAL_TYPES.includes(value.type as ManualType))
    invalid("type must be credit or debit; holds are only created by cart credit selection");
  const amount = assertPositiveAmount(value.amount);
  if (value.expected_balance === undefined) invalid("expected_balance is required");
  const result: {
    type: ManualType;
    amount: number;
    expected_balance: number;
    idempotency_key: string;
    description?: string;
  } = {
    type: value.type as ManualType,
    amount,
    expected_balance: finite(value.expected_balance, "expected_balance"),
    idempotency_key: identifier(value.idempotency_key, "idempotency_key"),
  };
  const description = optionalText(value.description, "description");
  if (description) result.description = description;
  return result;
};

export const parseSelectionInput = (body: unknown) => {
  const value = record(body ?? {}, ["amount"]);
  return { amount: value.amount === undefined ? undefined : assertPositiveAmount(value.amount) };
};

export const assertLedgerEntries = (entries: LedgerEntryInput[]) => {
  if (!Array.isArray(entries) || !entries.length) invalid("Ledger request is empty");
  for (const entry of entries) {
    if (!LEDGER_TYPES.includes(entry?.type)) invalid(`Unknown ledger type: ${String(entry?.type)}`);
    if (typeof entry.amount !== "number" || !Number.isFinite(entry.amount) || entry.amount <= 0)
      invalid("Ledger amounts must be finite and positive");
  }
};

export const parsePagination = (query: Record<string, unknown>, max = 100) => {
  const int = (value: unknown, fallback: number) => {
    if (value === undefined || value === "") return fallback;
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < 0) invalid("limit and offset must be nonnegative integers");
    return parsed;
  };
  return { limit: Math.min(int(query.limit, 20) || 20, max), offset: int(query.offset, 0) };
};
