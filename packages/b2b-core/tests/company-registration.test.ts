import { test } from "node:test";
import assert from "node:assert/strict";
import { companyRegistrationSchema } from "../src/lib/company-registration";
const valid = {
  name: "Atelier Martin",
  currency_code: "eur",
  billing_address: {
    address_1: "3 rue des Lilas",
    city: "Paris",
    postal_code: "75002",
    country_code: "fr",
  },
};
test("Company self registration accepts commercial identity and billing only", () => {
  assert.equal(companyRegistrationSchema.safeParse(valid).success, true);
  for (const extra of [
    { customer_id: "someone" },
    { status: "active" },
    { metadata: { approved: true } },
    { company_group_ids: ["trade"] },
    { email: "a@example.test" },
    { phone: "123" },
  ])
    assert.equal(
      companyRegistrationSchema.safeParse({ ...valid, ...extra }).success,
      false,
    );
  assert.equal(
    companyRegistrationSchema.safeParse({
      ...valid,
      billing_address: undefined,
    }).success,
    false,
  );
});
