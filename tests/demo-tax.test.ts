import { test } from "node:test";
import assert from "node:assert/strict";
import { demoTaxDecision } from "../apps/demo-backend/src/providers/demo-tax/policy";
test("synthetic tax fixture distinguishes domestic, verified intra-EU and evidenced export", () => {
  const a = {
    vat: { country_code: "de", verified: true },
    exports_verified: ["us"],
  };
  assert.equal(demoTaxDecision("fr", a, true).rate, 20);
  assert.equal(demoTaxDecision("de", a, true).rate, 0);
  assert.equal(demoTaxDecision("de", {}, true).rate, 20);
  assert.equal(demoTaxDecision("us", a, true).rate, 0);
  assert.throws(() => demoTaxDecision("us", {}, true), /export evidence/i);
  assert.throws(() => demoTaxDecision("gb", a, true), /not covered/i);
  assert.equal(
    demoTaxDecision("fr", a, false).rate,
    0,
    "Original zero-tax cart fixture remains unchanged",
  );
});
