import { MedusaError } from "@medusajs/framework/utils";
export type Band = { min_weight: number; max_weight: number; amount: number };
export type Tariff = {
  currency_code: string;
  is_tax_inclusive: boolean;
  zones: { name: string; countries: string[]; bands: Band[] }[];
};
export function validateTariff(t: Tariff): Tariff {
  if (
    !/^[a-z]{3}$/.test(t.currency_code) ||
    typeof t.is_tax_inclusive !== "boolean" ||
    !Array.isArray(t.zones) ||
    !t.zones.length
  )
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Currency, explicit tax mode and zones are required",
    );
  const countries = new Set<string>();
  for (const zone of t.zones) {
    if (!zone.name?.trim() || !zone.countries?.length || !zone.bands?.length)
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Each zone needs a name, countries and bands",
      );
    for (const country of zone.countries) {
      if (!/^[a-z]{2}$/.test(country) || countries.has(country))
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "Invalid or overlapping countries",
        );
      countries.add(country);
    }
    let previous = 0;
    for (const band of [...zone.bands].sort(
      (a, b) => a.min_weight - b.min_weight,
    )) {
      if (
        ![band.min_weight, band.max_weight, band.amount].every(
          Number.isFinite,
        ) ||
        band.min_weight !== previous ||
        band.max_weight <= band.min_weight ||
        band.amount < 0
      )
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "Bands must cover weight contiguously from zero without overlaps and have nonnegative prices",
        );
      previous = band.max_weight;
    }
  }
  return t;
}
export function totalWeight(items: any[]): number {
  if (!Array.isArray(items) || !items.length)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Shipping items required",
    );
  let weight = 0;
  for (const item of items) {
    const quantity = Number(item.quantity);
    if (!Number.isSafeInteger(quantity) || quantity <= 0)
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Positive integer quantity required",
      );
    if (item.requires_shipping === false) continue;
    const value =
      item.variant?.weight ??
      item.variant?.product?.weight ??
      item.product?.weight;
    if (value == null || !Number.isFinite(Number(value)) || Number(value) <= 0)
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Physical item ${item.variant_id ?? item.id ?? ""} has no positive weight in grams`,
      );
    weight += quantity * Number(value);
    if (!Number.isFinite(weight))
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Weight exceeds supported range",
      );
  }
  return weight;
}
export function quote(
  t: Tariff,
  country: string,
  currency: string,
  weight: number,
) {
  validateTariff(t);
  if (t.currency_code !== currency?.toLowerCase())
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "No rate for currency",
    );
  if (!Number.isFinite(weight) || weight <= 0)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Positive shippable weight required",
    );
  const zone = t.zones.find((z) =>
    z.countries.includes(country?.toLowerCase()),
  );
  const band = zone?.bands.find(
    (b) => weight > b.min_weight && weight <= b.max_weight,
  );
  if (!zone || !band)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "No rate covers destination and weight",
    );
  return {
    amount: band.amount,
    currency_code: t.currency_code,
    is_tax_inclusive: t.is_tax_inclusive,
    weight_grams: weight,
    country_code: country.toLowerCase(),
    zone: zone.name,
    band,
  };
}
