import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createMedusaContainer, Modules } from "@medusajs/framework/utils";
import { asValue } from "@medusajs/framework/awilix";
import { B2BExtensionRegistry } from "../src/extensions/registry";
import { registerCompanyWorkflow } from "../src/workflows/company-registration";
import { grantCompanyBuyerWorkflow } from "../src/workflows/company-buyer";
import { storeAdmissionRequests, acceptCompanyInvitation, approveAdmission } from "../src/lib/admission-api";
const payload = { legal_name: "Reviewed Ltd", country_code: "fr", currency_code: "eur", contact: { first_name: "A", last_name: "B", email: "buyer@example.test" }, billing_address: { address_1: "1 Street", city: "Paris", postal_code: "75001", country_code: "fr" } };
let refuseRegistration = false, refuseBuyer = false;
(registerCompanyWorkflow.hooks as any).validateCompanyRegistration((data: any) => {
  assert(Object.isFrozen(data.registration));
  const original = data.registration.customer_id;
  try { data.registration.customer_id = "forged"; } catch {}
  assert.equal(data.registration.customer_id, original);
  if (refuseRegistration) throw new Error("native registration refused");
});
(grantCompanyBuyerWorkflow.hooks as any).validateCompanyBuyerGrant((data: any) => {
  assert(Object.isFrozen(data.grant));
  const original = data.grant.customer.id;
  try { data.grant.customer.id = "forged"; } catch {}
  assert.equal(data.grant.customer.id, original);
  assert.equal(data.grant.invitation_token, undefined);
  if (refuseBuyer) throw new Error("native buyer refused");
});
function fixture(registry = new B2BExtensionRegistry()) {
  const writes: string[] = [], container = createMedusaContainer();
  const customer = { id: "customer", email: "buyer@example.test" };
  container.register({ b2b_core: asValue({ extensions: registry,
    submitAdmissionRequest: async () => { writes.push("admission"); return { admission_request: { id: "request", status: "approved" }, company: { id: "company" }, buyer: { customer_id: customer.id } }; },
    listCompanyInvitations: async () => [{ id: "invitation", company_id: "company" }],
    retrieveCompany: async () => ({ id: "company", name: "Company", status: "active", currency_code: "eur" }),
    listBuyers: async () => [],
    retrieveAdmissionRequest: async () => ({ id: "request", customer_id: customer.id, payload }),
    reviewAdmissionRequest: async (_id: string, input: any) => { writes.push("approve"); assert.equal(input.actor, "merchant"); return { admission_request: { id: "request", status: "approved" }, company: { id: input.company_id || "company" }, buyer: { customer_id: customer.id, active: true } }; },
    acceptCompanyInvitation: async (_token: string, actor: any) => { writes.push("accept"); assert.equal(actor.id, customer.id); return { company: { id: "company" }, buyer: { customer_id: actor.id } }; },
  }), [Modules.CUSTOMER]: asValue({ retrieveCustomer: async () => customer }), logger: asValue({ info() {}, warn() {}, error() {}, debug() {} }) });
  const req = { scope: container, method: "POST", body: payload, params: {}, query: {}, auth_context: { actor_type: "customer", actor_id: customer.id } } as any;
  const res = { statusCode: 200, value: null as any, setHeader() {}, status(code: number) { this.statusCode = code; return this; }, json(value: any) { this.value = value; return this; } } as any;
  return { writes, req, res };
}
test("admission registration native hook can refuse before Company, Buyer or request writes", async () => {
  refuseRegistration = true;
  const f = fixture();
  try { await assert.rejects(storeAdmissionRequests(f.req, f.res), (error: any) => { assert.match(error.message, /native registration refused/); return true; }); }
  finally { refuseRegistration = false; }
  assert.deepEqual(f.writes, []);
});
test("registration extensions still refuse admission before native final command", async () => {
  const f = fixture(new B2BExtensionRegistry().register({ id: "admission", validateRegistration: () => { throw new Error("registration extension refused"); } }));
  await assert.rejects(storeAdmissionRequests(f.req, f.res), (error: any) => { assert.match(error.message, /registration extension refused/); return true; });
  assert.deepEqual(f.writes, []);
});
test("immediate admission keeps the frozen registration hook and session Customer", async () => {
  const f = fixture(); await storeAdmissionRequests(f.req, f.res);
  assert.equal(f.res.statusCode, 201); assert.equal(f.res.value.buyer.customer_id, "customer");
  assert.deepEqual(f.writes, ["admission"]);
});
test("invitation consumption preserves Buyer native hook refusal before accepting or granting", async () => {
  refuseBuyer = true;
  const f = fixture(); f.req.body = { token: "a".repeat(43) };
  try { await assert.rejects(acceptCompanyInvitation(f.req, f.res), (error: any) => { assert.match(error.message, /native buyer refused/); return true; }); }
  finally { refuseBuyer = false; }
  assert.deepEqual(f.writes, []);
});
test("Buyer extension can refuse an invitation without consuming its token", async () => {
  const f = fixture(new B2BExtensionRegistry().register({ id: "quota", validateBuyerGrant: () => { throw new Error("buyer extension refused"); } }));
  f.req.body = { token: "a".repeat(43) };
  await assert.rejects(acceptCompanyInvitation(f.req, f.res), (error: any) => { assert.match(error.message, /buyer extension refused/); return true; });
  assert.deepEqual(f.writes, []);
});
test("successful invitation consumption keeps native identity and does not expose token to callbacks", async () => {
  const f = fixture(); f.req.body = { token: "a".repeat(43) };
  await acceptCompanyInvitation(f.req, f.res);
  assert.equal(f.res.value.buyer.customer_id, "customer"); assert.deepEqual(f.writes, ["accept"]);
});

test("merchant approval validation returns only validation state, never an invitation secret or business result", async () => {
  const f = fixture();
  const { result } = await registerCompanyWorkflow(f.req.scope).run({ input: { customer_id: "customer", name: payload.legal_name, currency_code: payload.currency_code, billing_address: payload.billing_address, validate_only: true } });
  assert.deepEqual(result, { validated: true }); assert.deepEqual(f.writes, []);
});

test("merchant approval grants the recorded applicant without invitation setup or notification", async () => {
  for (const body of [{}, { company_id: "existing-company" }]) {
    const f = fixture();
    f.req.auth_context = { actor_type: "user", actor_id: "merchant" };
    f.req.params = { id: "request" }; f.req.body = body;
    await approveAdmission(f.req, f.res);
    assert.equal(f.res.value.buyer.customer_id, "customer");
    assert.equal(f.res.value.buyer.active, true);
    assert.equal(f.res.value.invitation, undefined);
    assert.deepEqual(f.writes, ["approve"]);
  }
});

test("approval preserves registration validation for new companies and buyer validation for existing companies", async () => {
  for (const existing of [false, true]) {
    const f = fixture();
    f.req.auth_context = { actor_type: "user", actor_id: "merchant" };
    f.req.params = { id: "request" }; f.req.body = existing ? { company_id: "company" } : {};
    refuseRegistration = !existing; refuseBuyer = existing;
    try { await assert.rejects(approveAdmission(f.req, f.res), (error: any) => { assert.match(error.message, /native (registration|buyer) refused/); return true; }); }
    finally { refuseRegistration = false; refuseBuyer = false; }
    assert.deepEqual(f.writes, []);
  }
});

test("an access request whose native applicant was deleted cannot create an orphan company membership", async () => {
  const f = fixture();
  f.req.auth_context = { actor_type: "user", actor_id: "merchant" };
  f.req.params = { id: "request" }; f.req.body = {};
  f.req.scope.resolve(Modules.CUSTOMER).retrieveCustomer = async () => { throw new Error("Customer no longer exists"); };
  await assert.rejects(approveAdmission(f.req, f.res), /Customer no longer exists/);
  assert.deepEqual(f.writes, []);
});
