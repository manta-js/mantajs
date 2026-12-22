import assert from "node:assert/strict";
import { test } from "node:test";
import { negotiationIdentity } from "../src/admin/shared/lib/negotiation-identity";

test("negotiation identity shows its native number and company without raw-ID fallbacks", () => {
  assert.deepEqual(negotiationIdentity({ id: "private_proposal", company_id: "company/one", company: { name: " Atelier Rivage " }, draft_order: { display_id: 42 } }), {
    reference: "#42", company: "Atelier Rivage", companyLink: "/b2b/companies/company%2Fone", buyerName: "—", contact: "—", email: undefined,
  });
  const missing = negotiationIdentity({ id: "private_proposal", company_id: "private_company" });
  assert.equal(missing.reference, "—");
  assert.equal(missing.company, "—");
});
test("negotiation Buyer uses an ID-coherent customer relation, never transaction or delivery identity", () => {
  const dto = { id: "p", draft_order: { customer_id: "cus_actual", email: "checkout@example.test", shipping_address: { first_name: "Service", last_name: "Achats" } }, customer: { id: "cus_actual", first_name: "Alex", last_name: "Martin", email: "actual@example.test" } };
  assert.equal(negotiationIdentity(dto).contact, "Alex Martin");
  assert.equal(negotiationIdentity(dto).buyerName, "Alex Martin");
  assert.equal(negotiationIdentity(dto).email, "actual@example.test");
  assert.equal(negotiationIdentity({ id: "p", contact: "checkout@example.test" }).contact, "—");
  assert.equal(negotiationIdentity({ customer_id: "cus_actual", customer: { id: "cus_other", first_name: "Wrong", email: "checkout@example.test" }, email: "checkout@example.test" }).contact, "—");
});
