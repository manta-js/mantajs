import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import { createOrderWorkflow, convertDraftOrderWorkflow } from "@medusajs/medusa/core-flows";
import { registerNegotiationFeature, readNegotiatedDraftPurchase, readDraftPlacementAuthorization } from "@mantajs/core/negotiation";
import { publish, accept, confirm } from "@mantajs/core/negotiation/lib/api";
import { nativeNegotiatedDraft } from "@mantajs/core/negotiation/lib/draft-purchase";
/** Native ModuleSDK / PostgreSQL / public Buyer handlers. No simulated Draft or fake Cart. */
export default async function({ container }: any) {
 const db = container.resolve(ContainerRegistrationKeys.PG_CONNECTION); const checks: string[] = [];
 const record = (name: string) => { checks.push(name); writeFileSync(process.env.DRAFT_RESULT!, JSON.stringify({ checks }, null, 2)); };
 const marker = (await db.raw("select current_database() as database, token from factory_payment_receipt")).rows[0]; assert.equal(marker.database, process.env.PAYMENT_DATABASE); assert.equal(marker.token, process.env.PAYMENT_MARKER);
 const core = container.resolve("b2b_core"), engine = container.resolve("b2b_proposition_management"); registerNegotiationFeature(container, "sales-proposals");
 const key = randomUUID(); const customer = await container.resolve(Modules.CUSTOMER).createCustomers({ email: `draft-${key}@example.test` });
 const company = await core.createCompanies({ name: `Draft ${key}`, slug: `draft-${key}`, currency_code: "eur" });
 const buyer = await core.createBuyers({ company_id: company.id, customer_id: customer.id, active: true, role: "employee" });
 const address = { first_name: "Native", last_name: "Buyer", address_1: "1 Factory", city: "Paris", postal_code: "75001", country_code: "fr", phone: "0102030405" };
 await core.createCompanyAddresses({ company_id: company.id, kind: "billing", label: "Billing", ...address });
 const region = await container.resolve(Modules.REGION).createRegions({ name: `Draft ${key}`, currency_code: "eur", countries: ["fr"] });
 const channel = await container.resolve(Modules.SALES_CHANNEL).createSalesChannels({ name: `Draft ${key}` });
 const nativeOrder = container.resolve(Modules.ORDER);
 const fresh = async (value: string) => {
  const { result: draft } = await createOrderWorkflow(container).run({ input: { region_id: region.id, sales_channel_id: channel.id, currency_code: "eur", customer_id: customer.id, email: "transaction@example.test", status: "draft", is_draft_order: true, shipping_address: address, billing_address: address, items: [{ title: "Native commercial offer", quantity: 1, unit_price: value, requires_shipping: false }] } as any });
  await core.attachOrderContext({ order_id: draft.id, company_id: company.id, customer_id: customer.id, origin: "store", placed_by_actor_type: "user", placed_by_actor_id: "fixture-merchant", snapshot_version: 1, snapshot: { company: { id: company.id, name: company.name, currency_code: "eur" } } });
  const p = await engine.createPropositionWithFollowup({ proposition: { company_id: company.id, customer_id: customer.id, draft_order_id: draft.id, origin: "merchant", status: "draft", entry_mode: "direct", intent: "prepared_order", revision: 1 }, actor: { type: "user", id: "fixture-merchant" } });
  const req: any = { scope: container, method: "POST", originalUrl: `/admin/b2b/companies/${company.id}/propositions/${p.id}/publish`, params: { company_id: company.id, proposition_id: p.id }, auth_context: { actor_id: "fixture-merchant", actor_type: "user" }, body: { revision: 1 } };
  let response: any; const res: any = { json: (body: any) => { response = body; return res; }, status: () => res };
  await publish(req, res); assert.equal(response.proposition.status, "published");
  req.originalUrl = `/store/b2b/companies/${company.id}/propositions/${p.id}/accept`; req.auth_context = { actor_id: customer.id, actor_type: "customer" };
  await accept(req, res); assert(response.acceptance.id); assert.equal(response.order, null); assert.equal((await nativeOrder.retrieveOrder(draft.id)).is_draft_order, true);
  return { draft, p, req, res, response: () => response };
 };
 const f = await fresh("250.12345678901234567890"); record("native_public_Employee_acceptance_without_Order_or_PSP");
 const accepted = await readNegotiatedDraftPurchase(container, { company_id: company.id, customer_id: customer.id, draft_order_id: f.draft.id }); assert(accepted.acceptance_id); record("native_readonly_helper_real_Draft_and_immutable_acceptance");
 await assert.rejects(db.raw("update b2b_proposition_acceptance set revision=2 where id=?", [accepted.acceptance_id]), /immutable/); record("native_acceptance_immutable_at_database_boundary");
 await assert.rejects(() => convertDraftOrderWorkflow(container).run({ input: { id: f.draft.id } })); assert.equal((await nativeOrder.retrieveOrder(f.draft.id)).is_draft_order, true); record("native_SDK_conversion_refused_before_Order_placement");
 await assert.rejects(() => confirm(f.req, f.res), /Employee|Approval|approval/); assert.equal((await nativeOrder.retrieveOrder(f.draft.id)).is_draft_order, true); record("Employee_without_typed_provider_cannot_place");
 let prepares = 0, completes = 0, compensates = 0;
 core.extensions.register({ id: "qa.native-draft", validateDraftPlacement: async () => {}, prepareDraftPlacement: async (input: any) => { prepares++; assert.equal(input.cart_id, null); assert.equal(input.resource_reference.type, "draft_order"); return { reservation: "original-native-receipt" }; }, completeDraftPlacement: async (input: any) => { completes++; assert.equal(input.receipt.reservation, "original-native-receipt"); assert.equal((await nativeOrder.retrieveOrder(input.order_id)).is_draft_order, false); }, compensateDraftPlacement: async () => { compensates++; } });
 await confirm(f.req, f.res); assert(f.response().order.id); assert.equal((await nativeOrder.retrieveOrder(f.draft.id)).is_draft_order, false); assert.equal(prepares, 1); assert.equal(completes, 1); assert.equal(compensates, 0); record("native_Employee_placement_commits_initial_receipt_and_same_real_Order");
 await confirm(f.req, f.res); assert.equal(prepares, 1); assert.equal(completes, 1); record("native_committed_replay_never_prepares_or_converts_again");
 const [binding] = await core.listOrderContexts({ order_id: f.draft.id }); assert.equal(binding.placed_by_actor_id, customer.id); assert.equal(binding.placed_by_actor_type, "customer");
 const state = await readDraftPlacementAuthorization(container, { company_id: company.id, customer_id: customer.id, draft_order_id: f.draft.id }); assert.equal(state.order_id, f.draft.id); assert.equal(state.resume_available, false); record("native_public_Order_actor_and_readonly_committed_projection");
 const order = await nativeNegotiatedDraft(container, f.draft.id); assert.equal(order.is_draft_order, false); assert.equal(buyer.role, "employee");
}
