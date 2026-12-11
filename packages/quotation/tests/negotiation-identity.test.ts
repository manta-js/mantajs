import assert from "node:assert/strict";
import { test } from "node:test";
import { negotiationIdentity } from "../src/admin/shared/lib/negotiation-identity";

test("negotiation identity shows its native number and company without raw-ID fallbacks", () => {
  assert.deepEqual(negotiationIdentity({ id: "private_proposal", company_id: "company/one", company: { name: " Atelier Rivage " }, draft_order: { display_id: 42 } }), {
    reference: "#42", company: "Atelier Rivage", companyLink: "/b2b/companies/company%2Fone", contact: "—", email: undefined,
  });
  const missing = negotiationIdentity({ id: "private_proposal", company_id: "private_company" });
  assert.equal(missing.reference, "—");
  assert.equal(missing.company, "—");
});
test("negotiation contact uses the transaction contact, with one email fallback", () => {
  const dto = { id: "p", draft_order: { email: "checkout@example.test", shipping_address: { first_name: " Alex ", last_name: "Martin" } }, customer: { first_name: "Stale", email: "old@example.test" } };
  assert.equal(negotiationIdentity(dto).contact, "Alex Martin");
  assert.equal(negotiationIdentity(dto).email, "checkout@example.test");
  const emailOnly = negotiationIdentity({ id: "p", contact: "checkout@example.test" });
  assert.equal(emailOnly.contact, "checkout@example.test");
  assert.equal(emailOnly.email, undefined);
  assert.equal(negotiationIdentity({ id: "p", customer: { first_name: "Alex", last_name: "Martin", email: "a@example.test" }, email: "a@example.test" }).contact, "Alex Martin");
});
