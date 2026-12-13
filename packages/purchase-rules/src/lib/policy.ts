import BigNumber from "bignumber.js";
import { MedusaError } from "@medusajs/framework/utils";
export type MinimumVersion = {
  amount: unknown | null;
  version: number;
  company_id?: string | null;
};
export type MinimumEvaluationInput = {
  currency_code: string;
  merchandise_amount: unknown;
  company_id: string;
  cart_id?: string;
  shop?: MinimumVersion;
  company?: MinimumVersion;
  cart?: MinimumVersion;
  lists?: MinimumVersion[];
};
export type MinimumEvaluation = {
  allowed: boolean;
  currency_code: string;
  merchandise_amount: string;
  minimum_amount: string;
  missing_amount: string;
  source: "shop" | "company" | "cart" | "list" | "none";
  policy_version: number | null;
  basis: "merchandise_after_discounts_excluding_tax_shipping";
};
export function decimal(value: unknown, label = "amount"): BigNumber {
  if (typeof value === "number" && Math.abs(value) > Number.MAX_SAFE_INTEGER)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Unsafe numeric ${label}; use a decimal string`,
    );
  const text =
    typeof value === "string" || typeof value === "number"
      ? String(value)
      : value && typeof value === "object" && "toString" in value
        ? String(value)
        : "";
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,12})?$/.test(text) || text.length > 40)
    throw new MedusaError(MedusaError.Types.INVALID_DATA, `Invalid ${label}`);
  const number = new BigNumber(text);
  if (!number.isFinite() || number.isNegative())
    throw new MedusaError(MedusaError.Types.INVALID_DATA, `Invalid ${label}`);
  return number;
}
/** Native totals carry 20 significant digits and may use scientific notation.
 * Keep their precision separate from the merchant policy input's 12-digit scale.
 */
function nativeDecimal(value: unknown, label: string): BigNumber {
  let exact = value;
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const source = value as { value?: unknown; raw?: { value?: unknown } };
    exact = source.raw?.value ?? source.value ?? String(value);
  }
  if (typeof exact === "number" && Math.abs(exact) > Number.MAX_SAFE_INTEGER)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Unsafe numeric ${label}; use a decimal string`,
    );
  const text =
    typeof exact === "string" || typeof exact === "number" ? String(exact) : "";
  if (
    text.length > 128 ||
    !/^(?:0|[1-9]\d*)(?:\.\d+)?(?:e[+-]?\d{1,3})?$/i.test(text)
  )
    throw new MedusaError(MedusaError.Types.INVALID_DATA, `Invalid ${label}`);
  const number = new BigNumber(text);
  if (
    !number.isFinite() ||
    number.isNegative() ||
    Math.abs(number.e ?? 0) > 100
  )
    throw new MedusaError(MedusaError.Types.INVALID_DATA, `Invalid ${label}`);
  return number;
}
/** Monetary amounts are major currency units, as in native Medusa v2. */
export function evaluateMinimum(
  input: MinimumEvaluationInput,
): MinimumEvaluation {
  if (!/^[a-z]{3}$/.test(input.currency_code))
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Invalid currency_code",
    );
  const amount = nativeDecimal(input.merchandise_amount, "merchandise amount");
  let selected: MinimumVersion | undefined;
  let source: MinimumEvaluation["source"] = "none";
  // Explicit defaults are fallback only, never participants in targeted minima.
  const targeted = [input.company, ...(input.lists ?? [])].filter(
    (r): r is MinimumVersion => !!r && r.amount !== null,
  );
  for (const r of [
    input.shop,
    input.company,
    input.cart,
    ...(input.lists ?? []),
  ])
    if (r && r.amount === undefined)
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Malformed minimum policy",
      );
  if (targeted.length) {
    selected = targeted.reduce((a, b) =>
      decimal(a.amount).lte(decimal(b.amount)) ? a : b,
    );
    source = selected === input.company ? "company" : "list";
  } else if (input.shop && input.shop.amount !== null) {
    selected = input.shop;
    source = "shop";
  }
  if (
    input.cart &&
    input.cart.amount !== null &&
    input.cart.company_id === input.company_id
  ) {
    selected = input.cart;
    source = "cart";
  }
  const minimum = selected
    ? decimal(selected.amount, "minimum amount")
    : new BigNumber(0);
  const missing = BigNumber.maximum(minimum.minus(amount), 0);
  return {
    allowed: missing.isZero(),
    currency_code: input.currency_code,
    merchandise_amount: amount.toFixed(),
    minimum_amount: minimum.toFixed(),
    missing_amount: missing.toFixed(),
    source,
    policy_version: selected?.version ?? null,
    basis: "merchandise_after_discounts_excluding_tax_shipping",
  };
}
/** Native merchandise total and tax both include merchandise adjustments, excluding shipping. */
export function merchandiseAmount(cart: {
  item_total?: unknown;
  item_tax_total?: unknown;
  raw_item_total?: unknown;
  raw_item_tax_total?: unknown;
}): string {
  const total = nativeDecimal(
    cart.raw_item_total === undefined ? cart.item_total : cart.raw_item_total,
    "item_total",
  );
  const tax = nativeDecimal(
    cart.raw_item_tax_total === undefined
      ? cart.item_tax_total
      : cart.raw_item_tax_total,
    "item_tax_total",
  );
  if (tax.gt(total))
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Merchandise tax exceeds total",
    );
  return total.minus(tax).toFixed();
}
