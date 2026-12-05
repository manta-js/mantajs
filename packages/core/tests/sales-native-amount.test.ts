import assert from "node:assert/strict";
import { test } from "node:test";
import { asValue, createContainer } from "@medusajs/framework/awilix";
import { BigNumber, MedusaError } from "@medusajs/framework/utils";
import { prepareSalesOrder } from "../src/sales-scope";

async function prepare(total: unknown) {
  let captured: any;
  const scope = createContainer().register({
    sales_representative: asValue({
      prepareFact: async (input: any) => {
        captured = input;
      },
    }),
  });
  await prepareSalesOrder(scope as any, "order", "company", {
    total,
    currency_code: "eur",
  });
  return captured.amount;
}

for (const [label, value, expected] of [
  ["native BigNumber", new BigNumber(80), "80"],
  ["raw DTO", { value: "80.000000000000000000", precision: 20 }, "80"],
  ["string", "80.000000000000000000", "80"],
  ["number", 80.5, "80.5"],
  ["small exponent", "1e-30", "0.000000000000000000000000000001"],
  ["large exponent", new BigNumber("1e+30"), "1000000000000000000000000000000"],
  [
    "exact high precision",
    new BigNumber("90071992547409931234567890.12345678901234567891"),
    "90071992547409931234567890.12345678901234567891",
  ],
  ["zero", new BigNumber("0"), "0"],
  ["unknown", null, null],
  ["missing", undefined, null],
] as const) {
  test(`sales order snapshot preserves exact native amount: ${label}`, async () => {
    assert.equal(await prepare(value), expected);
  });
}

for (const value of [
  NaN,
  Infinity,
  -Infinity,
  -1,
  "NaN",
  "Infinity",
  "-0.01",
  { value: "NaN" },
  "1e10000000",
]) {
  test(`sales order snapshot rejects invalid amount ${String(value)}`, async () => {
    await assert.rejects(
      () => prepare(value),
      (error: any) => error.type === MedusaError.Types.INVALID_DATA,
    );
  });
}
