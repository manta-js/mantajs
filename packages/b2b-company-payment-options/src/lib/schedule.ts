import { z } from "@medusajs/framework/zod";
import {
  defaultCurrencies,
  MathBN,
  MedusaError,
} from "@medusajs/framework/utils";
export const dueSchema = z
  .object({
    event: z.enum(["confirmation", "invoice", "shipment", "fixed"]),
    days: z.number().int().min(0).max(36500).default(0),
    date: z.string().datetime({ offset: true }).optional(),
  })
  .strict()
  .superRefine((d, c) => {
    if ((d.event === "fixed") !== !!d.date)
      c.addIssue({
        code: "custom",
        message:
          "A fixed due event requires a date, other events do not accept a date",
      });
  });
const moneySchema = z.union([
  z.number().finite().nonnegative(),
  z.string().regex(/^\d+(\.\d+)?$/),
]);
export const installmentSchema = z
  .object({
    code: z.string().regex(/^[a-z][a-z0-9_]{0,49}$/),
    share: z.number().int().positive().max(1000000).optional(),
    amount: moneySchema.optional(),
    provider_id: z.string().min(1).max(200).optional(),
    due: dueSchema,
  })
  .strict()
  .superRefine((i, c) => {
    if ((i.share !== undefined) === (i.amount !== undefined))
      c.addIssue({
        code: "custom",
        message: "Specify exactly one of share or amount",
      });
  });
export const paymentTermsSchema = z
  .object({
    template_id: z.string().optional(),
    template_version: z.number().int().positive().optional(),
    confirmation: z.enum(["authorization", "commitment"]),
    release: z.enum(["paid", "commitment"]),
    installments: z.array(installmentSchema).min(1).max(120),
    currency_codes: z
      .array(z.string().regex(/^[a-z]{3}$/))
      .min(1)
      .optional(),
    min_total: moneySchema.optional(),
    max_total: moneySchema.optional(),
  })
  .strict()
  .superRefine((t, c) => {
    if (
      new Set(t.installments.map((i) => i.code)).size !== t.installments.length
    )
      c.addIssue({
        code: "custom",
        message: "Installment codes must be unique",
      });
  });
export type PaymentTerms = z.infer<typeof paymentTermsSchema>;
export type ScheduleMethod = {
  code: string;
  label: string;
  provider_id: string;
  kind: "immediate" | "deferred";
  instructions?: string;
  terms?: PaymentTerms;
};
export type ScheduledInstallment = {
  code: string;
  amount: number;
  provider_id: string;
  due_event: "confirmation" | "invoice" | "shipment" | "fixed";
  due_at: string | null;
  days: number;
};
export type BuiltSchedule = {
  currency_code: string;
  total: number;
  confirmation: "authorization" | "commitment";
  release: "paid" | "commitment";
  amount_due_now: number;
  anchor: string;
  installments: ScheduledInstallment[];
  method: ScheduleMethod;
};
export function invalid(message: string): never {
  throw new MedusaError(MedusaError.Types.INVALID_DATA, message);
}
export function parseInput<T extends z.ZodType>(
  schema: T,
  input: unknown,
): z.infer<T> {
  const result = schema.safeParse(input);
  if (!result.success)
    invalid(result.error.issues.map((i) => i.message).join("; "));
  return result.data;
}
export function currencyDigits(currency: string) {
  const digits = defaultCurrencies[currency.toUpperCase()]?.decimal_digits;
  if (digits === undefined) invalid("Unsupported currency");
  return digits;
}
export function minorUnits(value: number | string, currency: string): bigint {
  const digits = currencyDigits(currency);
  const s = String(value);
  if (!/^\d+(\.\d+)?$/.test(s)) invalid("Amount must be a nonnegative decimal");
  const [whole, fraction = ""] = s.split(".");
  if (fraction.length > digits && /[1-9]/.test(fraction.slice(digits)))
    invalid("Amount exceeds currency precision");
  return (
    BigInt(whole) * 10n ** BigInt(digits) +
    BigInt(fraction.slice(0, digits).padEnd(digits, "0") || "0")
  );
}
/** Native calculated totals/tax movements can carry subminor precision; payment obligations use half-up currency rounding. User-entered amounts continue through strict minorUnits. */
export function nativeMinorUnits(
  value: number | string,
  currency: string,
): bigint {
  const amount = MathBN.convert(value);
  if (!amount.isFinite() || amount.isNegative())
    invalid("Native amount must be a nonnegative finite decimal");
  return minorUnits(amount.toFixed(currencyDigits(currency), 4), currency);
}
export function majorUnits(value: bigint, currency: string): number {
  const n = Number(value) / 10 ** currencyDigits(currency);
  if (!Number.isSafeInteger(Number(value))) invalid("Amount is too large");
  return n;
}
export function dueDate(
  event: string,
  days: number,
  anchor: string,
  date?: string,
) {
  if (!Number.isFinite(Date.parse(anchor)))
    invalid("A valid schedule anchor is required");
  return event === "fixed"
    ? new Date(Date.parse(date!) + days * 86400000).toISOString()
    : event === "confirmation"
      ? new Date(Date.parse(anchor) + days * 86400000).toISOString()
      : null;
}
export function buildSchedule(
  method: ScheduleMethod,
  total: number | string,
  currency: string,
  anchor: string,
): BuiltSchedule {
  currency = currency.toLowerCase();
  const units = nativeMinorUnits(total, currency);
  if (units <= 0n) invalid("Schedule total must be positive");
  const t = parseInput(
    paymentTermsSchema,
    method.terms ?? {
      confirmation:
        method.kind === "immediate" ? "authorization" : "commitment",
      release: "paid",
      installments: [
        { code: "full", share: 1, due: { event: "confirmation", days: 0 } },
      ],
    },
  );
  if (t.currency_codes && !t.currency_codes.includes(currency))
    invalid("Payment terms do not permit this currency");
  if (t.min_total !== undefined && units < minorUnits(t.min_total, currency))
    invalid("Total is below the payment terms minimum");
  if (t.max_total !== undefined && units > minorUnits(t.max_total, currency))
    invalid("Total exceeds the payment terms maximum");
  const fixed = t.installments.reduce(
    (n, i) =>
      n + (i.amount !== undefined ? minorUnits(i.amount, currency) : 0n),
    0n,
  );
  const flex = t.installments.filter((i) => i.share !== undefined);
  const available = units - fixed;
  if (available < 0n || (!flex.length && available !== 0n))
    invalid("Installments must total the order amount");
  const weights = flex.reduce((n, i) => n + BigInt(i.share!), 0n);
  let allocated = 0n;
  const last = flex[flex.length - 1]?.code;
  const installments = t.installments.map((i) => {
    let amount =
      i.amount !== undefined
        ? minorUnits(i.amount, currency)
        : i.code === last
          ? available - allocated
          : (available * BigInt(i.share!)) / weights;
    if (i.share !== undefined) allocated += amount;
    if (amount <= 0n) invalid("Every installment must have a positive amount");
    return {
      code: i.code,
      amount: majorUnits(amount, currency),
      provider_id: i.provider_id ?? method.provider_id,
      due_event: i.due.event,
      due_at: dueDate(i.due.event, i.due.days, anchor, i.due.date),
      days: i.due.days,
    };
  });
  const amountDue = installments
    .filter((i) => i.due_at && Date.parse(i.due_at) <= Date.parse(anchor))
    .reduce((n, i) => n + minorUnits(i.amount, currency), 0n);
  if (t.confirmation === "authorization" && amountDue === 0n)
    invalid("Authorization terms require an amount due at confirmation");
  return {
    currency_code: currency,
    total: majorUnits(units, currency),
    confirmation: t.confirmation,
    release: t.release,
    amount_due_now: majorUnits(amountDue, currency),
    anchor,
    installments,
    method: { ...method, terms: t },
  };
}
export type NativeMovement = {
  id: string;
  kind: "capture" | "refund";
  amount: number;
  installment_code: string;
};
export function allocateMovements(
  installments: { code: string; amount: number }[],
  movements: NativeMovement[],
  currency = "eur",
) {
  const seen = new Set<string>();
  return installments.map((i) => {
    let paid = 0n;
    for (const m of movements) {
      const key = `${m.kind}:${m.id}`;
      if (m.installment_code !== i.code || seen.has(key)) continue;
      seen.add(key);
      paid +=
        (m.kind === "capture" ? 1n : -1n) * minorUnits(m.amount, currency);
    }
    const amount = minorUnits(i.amount, currency);
    if (paid < 0n || paid > amount)
      invalid("Native movements exceed installment bounds");
    return {
      ...i,
      paid: majorUnits(paid, currency),
      remaining: majorUnits(amount - paid, currency),
    };
  });
}
