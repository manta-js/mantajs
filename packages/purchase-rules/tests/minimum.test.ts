import test from "node:test";
import assert from "node:assert/strict";
import { BigNumber as NativeBigNumber } from "@medusajs/framework/utils";
import { decimal, evaluateMinimum, merchandiseAmount } from "../src/lib/policy";
const base = {
  currency_code: "eur",
  merchandise_amount: "90",
  company_id: "company_a",
  cart_id: "cart_a",
};
test("shop minimum blocks insufficient merchandise, independently of shipping", () => {
  const result = evaluateMinimum({
    ...base,
    shop: { amount: "100", version: 1 },
  });
  assert.equal(result.allowed, false);
  assert.equal(result.missing_amount, "10");
  assert.equal(result.source, "shop");
});
test("Company zero explicitly disables inherited shop minimum", () => {
  const result = evaluateMinimum({
    ...base,
    shop: { amount: "100", version: 1 },
    company: { amount: "0", version: 2 },
  });
  assert.equal(result.allowed, true);
  assert.equal(result.source, "company");
});
test("null Company override inherits and cart exception has priority", () => {
  const inherited = evaluateMinimum({
    ...base,
    shop: { amount: "100", version: 1 },
    company: { amount: null, version: 2 },
  });
  assert.equal(inherited.allowed, false);
  const exception = evaluateMinimum({
    ...base,
    shop: { amount: "100", version: 1 },
    cart: { amount: "80", version: 3, company_id: "company_a" },
  });
  assert.equal(exception.allowed, true);
  assert.equal(exception.source, "cart");
});
test("a cart exception cannot follow the cart to a different Company", () => {
  const result = evaluateMinimum({
    ...base,
    shop: { amount: "100", version: 1 },
    cart: { amount: "0", version: 3, company_id: "company_b" },
  });
  assert.equal(result.allowed, false);
  assert.equal(result.source, "shop");
});
test("decimal arithmetic preserves a tiny deficit and equality passes", () => {
  assert.equal(
    evaluateMinimum({
      ...base,
      merchandise_amount: "0.299999",
      shop: { amount: "0.3", version: 1 },
    }).missing_amount,
    "0.000001",
  );
  assert.equal(
    evaluateMinimum({
      ...base,
      merchandise_amount: "0.3",
      shop: { amount: "0.3", version: 1 },
    }).allowed,
    true,
  );
});
test("malformed and negative values fail closed", () => {
  for (const amount of ["NaN", "-1", "Infinity", "", "1e999"])
    assert.throws(() =>
      evaluateMinimum({
        ...base,
        merchandise_amount: amount,
        shop: { amount: "100", version: 1 },
      }),
    );
});

test("merchandise basis excludes shipping and discounted item taxes", () => {
  assert.equal(
    merchandiseAmount({ item_total: "96", item_tax_total: "16" }),
    "80",
  );
  assert.equal(
    merchandiseAmount({
      item_total: { toString: () => "0.3" },
      item_tax_total: { toString: () => "0.1" },
    }),
    "0.2",
  );
  assert.throws(() =>
    merchandiseAmount({ item_total: "10", item_tax_total: "11" }),
  );
  assert.throws(() => merchandiseAmount({ item_total: "10" }));
});

test("unsafe number input is refused but exact decimal strings are preserved", () => {
  assert.throws(() =>
    evaluateMinimum({
      ...base,
      merchandise_amount: Number.MAX_SAFE_INTEGER + 1,
    }),
  );
  assert.equal(
    evaluateMinimum({
      ...base,
      merchandise_amount: "9007199254740993",
      shop: { amount: "9007199254740994", version: 1 },
    }).missing_amount,
    "1",
  );
  assert.throws(() =>
    evaluateMinimum({ ...base, shop: { amount: undefined, version: 1 } }),
  );
});

test("native cart amounts preserve BigNumber precision independently of merchant input scale", () => {
  assert.equal(
    merchandiseAmount({
      item_total: new NativeBigNumber("160"),
      item_tax_total: new NativeBigNumber("0"),
    }),
    "160",
  );
  const tiny = merchandiseAmount({
    item_total: new NativeBigNumber("0.000000000000001"),
    item_tax_total: new NativeBigNumber("0"),
  });
  assert.equal(tiny, "0.000000000000001");
  assert.equal(
    evaluateMinimum({
      ...base,
      merchandise_amount: tiny,
      shop: { amount: "0", version: 1 },
    }).allowed,
    true,
  );
  assert.throws(
    () => decimal("0.000000000000001"),
    "merchant minimum input keeps its documented scale limit",
  );
});

test("native raw totals retain exact values beyond the numeric DTO precision", () => {
  assert.equal(
    merchandiseAmount({
      item_total: 9007199254740992,
      item_tax_total: 0,
      raw_item_total: { value: "9007199254740993.125", precision: 20 },
      raw_item_tax_total: { value: "0.125", precision: 20 },
    }),
    "9007199254740993",
  );
});

test("company credit is settlement and never lowers merchandise minimum basis", () => {
  const cart = {
    item_total: "200",
    item_tax_total: "0",
    total: "80",
    credit_lines: [{ amount: "120" }],
  };
  assert.equal(merchandiseAmount(cart), "200");
  assert.equal(
    evaluateMinimum({
      ...base,
      merchandise_amount: merchandiseAmount(cart),
      shop: { amount: "200", version: 1 },
    }).allowed,
    true,
  );
});
