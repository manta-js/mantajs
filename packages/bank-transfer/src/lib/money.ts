import {
  BigNumber,
  defaultCurrencies,
  MedusaError,
} from "@medusajs/framework/utils";
export function digits(currency: string) {
  const d = defaultCurrencies[currency.toUpperCase()]?.decimal_digits;
  if (d === undefined)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Unsupported currency",
    );
  return d;
}
export function minor(value: unknown, currency: string, rounded = false) {
  const d = digits(currency),
    v = new BigNumber(value as number).numeric;
  if (!Number.isFinite(v) || v < 0)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Amount must be nonnegative",
    );
  const s = rounded ? v.toFixed(d) : String(v);
  const [whole, fraction = ""] = s.split(".");
  if (!/^\d+$/.test(whole) || fraction.length > d)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Invalid currency precision",
    );
  return (
    BigInt(whole) * 10n ** BigInt(d) + BigInt(fraction.padEnd(d, "0") || "0")
  );
}
export const major = (value: bigint, currency: string) =>
  Number(value) / 10 ** digits(currency);
