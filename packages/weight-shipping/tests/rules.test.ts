import test from "node:test";
import assert from "node:assert/strict";
import { quote, validateTariff, totalWeight } from "../src/lib/rules";
const tariff = {
  currency_code: "eur",
  is_tax_inclusive: false,
  zones: [
    {
      name: "France",
      countries: ["fr"],
      bands: [
        { min_weight: 0, max_weight: 3000, amount: 8.5 },
        { min_weight: 3000, max_weight: 5000, amount: 12 },
      ],
    },
    {
      name: "USA",
      countries: ["us"],
      bands: [{ min_weight: 0, max_weight: 5000, amount: 25 }],
    },
  ],
};
test("2999, 3000, 3001 grams select exclusive lower/inclusive upper boundaries", () => {
  for (const [weight, amount] of [
    [2999, 8.5],
    [3000, 8.5],
    [3001, 12],
  ])
    assert.equal(quote(tariff, "FR", "eur", weight).amount, amount);
});
test("country and currency never silently fall back", () => {
  assert.equal(quote(tariff, "us", "eur", 3000).amount, 25);
  assert.throws(() => quote(tariff, "ca", "eur", 3000));
  assert.throws(() => quote(tariff, "fr", "usd", 3000));
  assert.throws(() => quote(tariff, "fr", "eur", 5001));
});
test("missing physical weight fails; variants take precedence, digital excluded", () => {
  assert.equal(
    totalWeight([
      {
        quantity: 2,
        requires_shipping: true,
        variant: { weight: 30, product: { weight: 90 } },
      },
      {
        quantity: 1,
        requires_shipping: true,
        variant: { weight: null, product: { weight: 50 } },
      },
      { quantity: 5, requires_shipping: false },
    ]),
    110,
  );
  assert.throws(() =>
    totalWeight([
      {
        quantity: 1,
        requires_shipping: true,
        variant: { weight: null, product: { weight: null } },
      },
    ]),
  );
  assert.throws(() => totalWeight([{ quantity: 1, variant: { weight: 0 } }]));
  assert.throws(() => totalWeight([{ quantity: -1, variant: { weight: 10 } }]));
});
test("ambiguous countries, overlapping bands and gaps rejected", () => {
  assert.throws(() =>
    validateTariff({ ...tariff, zones: [tariff.zones[0], tariff.zones[0]] }),
  );
  for (const min of [2000, 3100])
    assert.throws(() =>
      validateTariff({
        ...tariff,
        zones: [
          {
            ...tariff.zones[0],
            bands: [
              tariff.zones[0].bands[0],
              { min_weight: min, max_weight: 5000, amount: 12 },
            ],
          },
        ],
      }),
    );
  assert.throws(() => validateTariff({ ...tariff, currency_code: "" }));
  assert.throws(() => quote(tariff, "fr", "eur", 0));
});
