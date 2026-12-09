import "reflect-metadata";
import { createMedusaContainer, Modules } from "@medusajs/framework/utils";
import { asValue } from "@medusajs/framework/awilix";
import { B2BExtensionRegistry } from "../src/extensions/registry";
import { test } from "node:test";
import assert from "node:assert/strict";
import { storeAdmissionRequests, storeAdmissionRequest, acceptCompanyInvitation, companyInvitations, storeAdmissionSettings, deliverCompanyInvitation } from "../src/lib/admission-api";
import { publicInvitation, publicAdmission, tokenHash } from "../src/lib/admission-policy";
const payload = { legal_name: "Reviewed Ltd", country_code: "fr", currency_code: "eur", contact: { first_name: "Alex", last_name: "Buyer", email: "alex@example.test" }, billing_address: { address_1: "1 rue test", city: "Paris", postal_code: "75001", country_code: "fr" } };
const response = () => ({ statusCode: 200, value: undefined as any, setHeader() {}, status(code: number) { this.statusCode = code; return this; }, json(value: any) { this.value = value; return this; } });
function request(service: any, overrides = {}) {
  const scope = createMedusaContainer();
  scope.register({ b2b_core: asValue({ extensions: new B2BExtensionRegistry(), ...service }), [Modules.CUSTOMER]: asValue({ retrieveCustomer: async () => ({ id: "native-customer", email: "alex@example.test" }) }), logger: asValue({ info() {}, warn() {}, error() {}, debug() {} }) });
  return { method: "POST", body: payload, params: { id: "foreign", company_id: "company" }, query: {}, auth_context: { actor_type: "customer", actor_id: "native-customer" }, scope, ...overrides } as any;
}
test("Store intake records only a pending request, with identity derived from native Customer", async () => {
  let input: any;
  const svc = { submitAdmissionRequest: async (...args: any[]) => { input = args; return { admission_request: { id: "request", status: "pending", payload, fingerprint: "private", reviewed_by: "merchant" } }; } };
  const res = response(); await storeAdmissionRequests(request(svc), res as any);
  assert.equal(res.statusCode, 202); assert.equal(res.value.admission_request.status, "pending");
  assert.equal(input[1], "native-customer"); assert.equal(res.value.company, undefined);
  assert.equal(res.value.admission_request.fingerprint, undefined); assert.equal(res.value.admission_request.reviewed_by, undefined);
});
test("Store rejects forged contact identity and actor-less intake before persisting", async () => {
  let called = false; const svc = { submitAdmissionRequest: async () => { called = true; } };
  await assert.rejects(storeAdmissionRequests(request(svc, { body: { ...payload, contact: { ...payload.contact, email: "victim@example.test" } } }), response() as any));
  await assert.rejects(storeAdmissionRequests(request(svc, { auth_context: { actor_type: "user", actor_id: "admin" } }), response() as any));
  assert.equal(called, false);
});
test("Store request detail filters both ID and authenticated Customer; foreign is not found", async () => {
  let filters: any; const svc = { listAdmissionRequests: async (value: any) => { filters = value; return []; } };
  await assert.rejects(storeAdmissionRequest(request(svc), response() as any));
  assert.deepEqual(filters, { id: "foreign", customer_id: "native-customer" });
});
test("Invitation DTO excludes token hash and derives expiry without exposing a new access grant", () => {
  const row = publicInvitation({ id: "invitation", status: "pending", expires_at: new Date(0), token_hash: "secret-hash" });
  assert.equal(row.status, "expired"); assert.equal(row.token_hash, undefined);
  assert.equal(publicAdmission({ id: "request", reviewed_by: "user", fingerprint: "private", reason: "Reason" }).reason, "Reason");
});
test("A Customer cannot call merchant invitation issuance", async () => {
  let called = false;
  await assert.rejects(companyInvitations(request({ issueCompanyInvitation: async () => { called = true; } }), response() as any));
  assert.equal(called, false);
});
test("acceptance derives native Customer, refuses malformed tokens before service", async () => {
  let called = false;
  await assert.rejects(acceptCompanyInvitation(request({ acceptCompanyInvitation: async () => { called = true; } }, { body: { token: "bad" } }), response() as any));
  assert.equal(called, false);
});

test("anonymous settings disclose only the registration policy", async () => {
  const res = response();
  await storeAdmissionSettings(request({ listAdmissionSettings: async () => [{ registration_mode: "invitation_only", invitations_enabled: false, enabled: true, accept_url: "https://private.example/accept" }] }, { auth_context: undefined, method: "GET" }), res as any);
  assert.deepEqual(res.value, { admission_settings: { registration_mode: "invitation_only", invitations_enabled: false } });
});
test("immediate intake preserves the request envelope and ignores forged mode fields", async () => {
  const svc = { submitAdmissionRequest: async () => ({ admission_request: { id: "r", status: "approved" }, company: { id: "c" }, buyer: { customer_id: "native-customer" } }) };
  const res = response(); await storeAdmissionRequests(request(svc), res as any);
  assert.equal(res.statusCode, 201); assert.equal(res.value.company.id, "c"); assert.equal(res.value.admission_request.status, "approved");
  await assert.rejects(storeAdmissionRequests(request(svc, { body: { ...payload, registration_mode: "immediate" } }), response() as any));
});


test("Invitation delivery records only its token generation through the atomic service", async () => {
  let captured: any;
  const row = { id: "invitation", company_id: "company", email: "invited@example.test", status: "pending", token_hash: "private", delivery_attempts: 4 };
  const svc = {
    listAdmissionSettings: async () => [{ registration_mode: "review", invitations_enabled: true, enabled: false, accept_url: "https://shop.example/accept" }],
    updateCompanyInvitations: async () => {}, retrieveCompanyInvitation: async () => row,
    recordInvitationDeliveryAtomic: async (...args: any[]) => { captured = args; return { invitation: row, applied: true }; },
  };
  const result = await deliverCompanyInvitation(request(svc), { invitation: row, token: "token-generation" });
  assert.equal(captured?.[0], row.id);
  assert.equal(captured?.[1], tokenHash("token-generation"));
  assert.deepEqual(captured?.[2], { delivery_status: "not_sent", delivery_error: "notifications_disabled" });
  assert.equal(captured?.[3], false);
  assert.equal(result.invitation.token_hash, undefined);
});
test("A rotated invitation cannot return its obsolete link after delivery finishes", async () => {
  const row = { id: "invitation", email: "invited@example.test", status: "pending" };
  const svc = {
    listAdmissionSettings: async () => [{ registration_mode: "review", invitations_enabled: true, enabled: false, accept_url: "https://shop.example/accept" }],
    updateCompanyInvitations: async () => {}, retrieveCompanyInvitation: async () => row,
    recordInvitationDeliveryAtomic: async () => ({ invitation: row, applied: false }),
  };
  await assert.rejects(() => deliverCompanyInvitation(request(svc), { invitation: row, token: "obsolete" }), /changed during delivery/);
});
