import { dirname, join } from "node:path";
import { MedusaModule } from "@medusajs/framework/modules-sdk";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { ContainerRegistrationKeys, Modules, ModulesSdkUtils } from "@medusajs/framework/utils";
import { createOrderWorkflow, convertDraftOrderWorkflow, createOrUpdateOrderPaymentCollectionWorkflow } from "@medusajs/medusa/core-flows";
import { registerNegotiationFeature, readNegotiatedDraftPurchase, readDraftPlacementAuthorization, withPropositionLease } from "@mantajs/core/negotiation";
import { publish, accept, confirm } from "@mantajs/core/negotiation/lib/api";
import { nativeNegotiatedDraft } from "@mantajs/core/negotiation/lib/draft-purchase";
/** Native ModuleSDK / PostgreSQL / public Buyer handlers. No simulated Draft or fake Cart. */
export default async function({ container }: any) {
 const db = container.resolve(ContainerRegistrationKeys.PG_CONNECTION); const checks: string[] = [];
 const record = (name: string) => { checks.push(name); writeFileSync(process.env.DRAFT_RESULT!, JSON.stringify({ checks }, null, 2)); };
 const marker = (await db.raw("select current_database() as database, token from factory_payment_receipt")).rows[0]; assert.equal(marker.database, process.env.PAYMENT_DATABASE); assert.equal(marker.token, process.env.PAYMENT_MARKER);
 record("native_plugin_bootstrap_and_owned_database_identity");
 const core = container.resolve("b2b_core"), engine = container.resolve("b2b_proposition_management"); registerNegotiationFeature(container, "sales-proposals");
 const key = randomUUID(); const customer = await container.resolve(Modules.CUSTOMER).createCustomers({ email: `draft-${key}@example.test` });
 const company = await core.createCompanies({ name: `Draft ${key}`, slug: `draft-${key}`, currency_code: "eur" });
 const sales = container.hasRegistration("sales_representative") ? container.resolve("sales_representative") : undefined;
 const representative = sales ? await container.resolve(Modules.USER).createUsers({ email: `sales-${key}@example.test`, first_name: "Native", last_name: "Representative" }) : undefined;
 if (sales) await sales.setCompanyRepresentative(company.id, representative.id, representative.id);
 const buyer = await core.createBuyers({ company_id: company.id, customer_id: customer.id, active: true, role: "employee" });
 const address = { first_name: "Native", last_name: "Buyer", address_1: "1 Factory", city: "Paris", postal_code: "75001", country_code: "fr", phone: "0102030405" };
 await core.createCompanyAddresses({ company_id: company.id, kind: "billing", label: "Billing", ...address });
 const region = await container.resolve(Modules.REGION).createRegions({ name: `Draft ${key}`, currency_code: "eur", countries: ["fr"] });
 const channel = await container.resolve(Modules.SALES_CHANNEL).createSalesChannels({ name: `Draft ${key}` });
 await container.resolve(ContainerRegistrationKeys.LINK).create({ [Modules.REGION]: { region_id: region.id }, [Modules.PAYMENT]: { payment_provider_id: "pp_system_default" } });
 const nativeOrder = container.resolve(Modules.ORDER);
 record("native_Company_Buyer_region_channel_provisioned");
 const fresh = async (value: string, variantId?: string, quantity = 1) => {
  const { result: draft } = await createOrderWorkflow(container).run({ input: { region_id: region.id, sales_channel_id: channel.id, currency_code: "eur", customer_id: customer.id, email: "transaction@example.test", status: "draft", is_draft_order: true, shipping_address: address, billing_address: address, items: [{ title: "Native commercial offer", ...(variantId ? { variant_id: variantId } : {}), quantity, unit_price: value, requires_shipping: false }] } as any });
  record("native_Draft_created_by_createOrderWorkflow");
  await core.attachOrderContext({ order_id: draft.id, company_id: company.id, customer_id: customer.id, origin: "store", placed_by_actor_type: "user", placed_by_actor_id: "fixture-merchant", snapshot_version: 1, snapshot: { company: { id: company.id, name: company.name, currency_code: "eur" } } });
  const p = await engine.createPropositionWithFollowup({ proposition: { company_id: company.id, customer_id: customer.id, draft_order_id: draft.id, origin: "merchant", status: "draft", entry_mode: "direct", intent: "prepared_order", revision: 1 }, actor: { type: "user", id: "fixture-merchant" } });
  const req: any = { scope: container, method: "POST", originalUrl: `/admin/b2b/companies/${company.id}/propositions/${p.id}/publish`, params: { company_id: company.id, proposition_id: p.id }, auth_context: { actor_id: "fixture-merchant", actor_type: "user" }, body: { revision: 1 } };
  let response: any; const res: any = { json: (body: any) => { response = body; return res; }, status: () => res };
  record("native_Draft_Company_context_and_proposition_linked");
  await publish(req, res); record("native_Admin_offer_published"); assert.equal(response.proposition.status, "published");
  req.originalUrl = `/store/b2b/companies/${company.id}/propositions/${p.id}/accept`; req.auth_context = { actor_id: customer.id, actor_type: "customer" };
  await accept(req, res); assert(response.acceptance.id); assert.equal(response.order, null); assert.equal((await nativeOrder.retrieveOrder(draft.id)).is_draft_order, true);
  return { draft, p, req, res, response: () => response };
 };
 const f = await fresh("0.12345678901234567891"); record("native_public_Employee_acceptance_without_Order_or_PSP");
 const actualDraft = await nativeNegotiatedDraft(container, f.draft.id);
 await assert.rejects(() => container.resolve(Modules.INVENTORY).createReservationItems({ line_item_id: actualDraft.items[0].id, inventory_item_id: "never-used", location_id: "never-used", quantity: 1 }), /placement gateway/); record("native_Inventory_refused_before_any_reservation_or_stock_lookup");
 const { result: collections } = await createOrUpdateOrderPaymentCollectionWorkflow(container).run({ input: { order_id: f.draft.id } });
 const collection = Array.isArray(collections) ? collections[0] : collections; assert(collection?.id); assert(collection.amount !== undefined);
 await assert.rejects(() => container.resolve(Modules.PAYMENT).createPaymentSession(collection.id, { provider_id: "pp_system_default", amount: collection.amount, currency_code: "eur" }), /placement gateway/);
 assert.equal(Number((await db.raw("select count(*) as count from payment_session where payment_collection_id=?", [collection.id])).rows[0].count), 0); record("native_Payment_refused_before_local_session_and_System_provider");
 const accepted = await readNegotiatedDraftPurchase(container, { company_id: company.id, customer_id: customer.id, draft_order_id: f.draft.id }); assert(accepted.acceptance_id);
 const exactAcceptance = await engine.retrievePropositionAcceptance(accepted.acceptance_id); assert.equal(exactAcceptance.financial_snapshot.amount, "0.12345678901234567891"); record("native_readonly_helper_real_Draft_and_immutable_acceptance");
 await assert.rejects(db.raw("update b2b_proposition_acceptance set revision=2 where id=?", [accepted.acceptance_id]), /immutable/); record("native_acceptance_immutable_at_database_boundary");
 await assert.rejects(() => convertDraftOrderWorkflow(container).run({ input: { id: f.draft.id } })); assert.equal((await nativeOrder.retrieveOrder(f.draft.id)).is_draft_order, true); record("native_SDK_conversion_refused_before_Order_placement");
 await assert.rejects(() => confirm(f.req, f.res), /Employee|Approval|approval/); assert.equal((await nativeOrder.retrieveOrder(f.draft.id)).is_draft_order, true); record("Employee_without_authorizing_receipt_cannot_place");
 let prepares = 0, completes = 0, compensates = 0; let rejectNewAuthorization = false;
 core.extensions.register({ id: "qa.native-draft", validateDraftPlacement: async () => { if (rejectNewAuthorization) throw new Error("policy changed after native conversion"); }, prepareDraftPlacement: async (input: any) => { prepares++; assert.equal(input.cart_id, null); assert.equal(input.resource_reference.type, "draft_order"); return { reservation: "original-native-receipt" }; }, completeDraftPlacement: async (input: any) => { completes++; assert.equal(input.receipt.reservation, "original-native-receipt"); assert.equal((await nativeOrder.retrieveOrder(input.order_id)).is_draft_order, false); }, compensateDraftPlacement: async () => { compensates++; } });
 if (sales) assert.equal(await sales.getFactByKey(`order.placed:${f.draft.id}`), null, "Commercial acceptance cannot invent an Order placement fact");
 await confirm(f.req, f.res); assert(f.response().order.id); assert.equal((await nativeOrder.retrieveOrder(f.draft.id)).is_draft_order, false); assert.equal(prepares, 1); assert.equal(completes, 1); assert.equal(compensates, 0); record("native_Employee_placement_commits_initial_receipt_and_same_real_Order");
 await confirm(f.req, f.res); assert.equal(prepares, 1); assert.equal(completes, 1); record("native_committed_replay_never_prepares_or_converts_again");
 if (sales) {
  const fact = await sales.getFactByKey(`order.placed:${f.draft.id}`); assert.equal(fact.state, "committed"); assert.equal(fact.subject_id, f.draft.id); assert.equal(fact.responsible_user_id, representative.id); assert.equal(fact.actor_id, customer.id); assert.equal(fact.actor_type, "customer"); assert.equal(fact.source_id, f.p.id); assert.equal(fact.amount, "0.12345678901234567891");
  assert.equal(Number((await db.raw("select count(*) as count from sales_fact where dedupe_key=? and deleted_at is null", [`order.placed:${f.draft.id}`])).rows[0].count), 1); record("native_Sales_actual_Order_fact_committed_once_exact_raw_amount_and_original_responsibility");
 }

 const [binding] = await core.listOrderContexts({ order_id: f.draft.id }); assert.equal(binding.placed_by_actor_id, customer.id); assert.equal(binding.placed_by_actor_type, "customer");
 const state = await readDraftPlacementAuthorization(container, { company_id: company.id, customer_id: customer.id, draft_order_id: f.draft.id }); assert("order_id" in state); assert.equal(state.order_id, f.draft.id); assert.equal(state.resume_available, false); record("native_public_Order_actor_and_readonly_committed_projection");
 const compensated = await fresh("100"); const originalUpdate = nativeOrder.updateOrders; const beforePrepare = prepares, beforeCompensate = compensates, beforeComplete = completes;
 const failConversion = async function(this: any, ...args: any[]) { const rows = Array.isArray(args[0]) ? args[0] : [args[0]]; if (rows.some((row: any) => row.id === compensated.draft.id && row.is_draft_order === false)) throw new Error("synthetic native conversion write failed"); return originalUpdate.apply(this, args); };
 for (const symbol of Object.getOwnPropertySymbols(originalUpdate)) Object.defineProperty(failConversion, symbol, Object.getOwnPropertyDescriptor(originalUpdate, symbol)!);
 nativeOrder.updateOrders = failConversion;
 try { await assert.rejects(() => confirm(compensated.req, compensated.res), error => JSON.stringify(error).includes("synthetic native conversion")); } finally { nativeOrder.updateOrders = originalUpdate; }
 assert.equal((await nativeOrder.retrieveOrder(compensated.draft.id)).is_draft_order, true); assert.equal(prepares, beforePrepare + 1); assert.equal(compensates, beforeCompensate + 1); assert.equal(completes, beforeComplete);
 const attempts = await engine.listPropositionPlacementAttempts({ draft_order_id: compensated.draft.id }); assert.equal(attempts.length, 1); assert.equal(attempts[0].state, "canceled"); record("native_proven_prePSP_conversion_rollback_compensates_initial_receipt_once");
 await confirm(compensated.req, compensated.res); assert.equal((await nativeOrder.retrieveOrder(compensated.draft.id)).is_draft_order, false); assert.equal(prepares, beforePrepare + 2); assert.equal(compensates, beforeCompensate + 1); assert.equal(completes, beforeComplete + 1); record("native_compensated_attempt_retry_uses_one_new_authorization_and_real_conversion");
 if (container.hasRegistration("purchase_rules")) {
  assert(representative, "The native Rules composition seeds a real merchant User");
  const product = await container.resolve(Modules.PRODUCT).createProducts({ title: `Native lot ${key}`, status: "published" });
  const variant = await container.resolve(Modules.PRODUCT).createProductVariants({ product_id: product.id, title: "Native variant", sku: `native-lot-${key}`, manage_inventory: true, allow_backorder: false });
  const inventory = container.resolve(Modules.INVENTORY); const inventoryItem = await inventory.createInventoryItems({ sku: variant.sku, title: "Native inventory" });
  const location = await container.resolve(Modules.STOCK_LOCATION).createStockLocations({ name: `Native stock ${key}`, address: { address_1: "1 Factory", city: "Paris", postal_code: "75001", country_code: "fr" } });
  await inventory.createInventoryLevels({ inventory_item_id: inventoryItem.id, location_id: location.id, stocked_quantity: 100 });
  const link = container.resolve(ContainerRegistrationKeys.LINK);
  await link.create({ [Modules.PRODUCT]: { variant_id: variant.id }, [Modules.INVENTORY]: { inventory_item_id: inventoryItem.id }, data: { required_quantity: 1 } });
  await link.create({ [Modules.PRODUCT]: { product_id: product.id }, [Modules.SALES_CHANNEL]: { sales_channel_id: channel.id } });
  await link.create({ [Modules.SALES_CHANNEL]: { sales_channel_id: channel.id }, [Modules.STOCK_LOCATION]: { stock_location_id: location.id } });
  // Public native Admin handler used as a trusted fixture caller; HTTP auth is a separate matrix.
  const ruleRoot = dirname(require.resolve("@mantajs/purchase-rules/package.json")); const { POST: saveRule } = require(join(ruleRoot, ".medusa/server/src/api/admin/b2b/purchase-rule-lists/route.js"));
  const writeRule = async (body: any) => { const response: any = { setHeader() {}, json() {} }; await saveRule({ scope: container, auth_context: { actor_type: "user", actor_id: representative.id }, body }, response); };
  const lot = { rule_key: "native_variant_lot", name: "Native variant lot", kind: "quantity", product_id: product.id, variant_id: variant.id, currency_code: null, audience: "all_b2b", audience_ids: [], value: "2", expected_version: 0, reason: "Native Draft qualification", request_key: `lot-${key}` };
  await writeRule(lot);
  const reservationsFor = async (draftId: string) => { const value = await nativeNegotiatedDraft(container, draftId); return inventory.listReservationItems({ line_item_id: value.items.map((item: any) => item.id) }); };
  const odd = await fresh("20", variant.id, 3); await assert.rejects(() => confirm(odd.req, odd.res), /multiple of 2/); assert.equal((await nativeOrder.retrieveOrder(odd.draft.id)).is_draft_order, true); assert.equal((await reservationsFor(odd.draft.id)).length, 0); record("native_PR_variant_lot_refuses_odd_Employee_Draft_before_inventory_and_conversion");
  await core.updateBuyers({ id: buyer.id, role: "admin" }); const adminOdd = await fresh("20", variant.id, 3); await assert.rejects(() => confirm(adminOdd.req, adminOdd.res), /multiple of 2/); assert.equal((await reservationsFor(adminOdd.draft.id)).length, 0); await core.updateBuyers({ id: buyer.id, role: "employee" }); record("native_Company_Buyer_Admin_respects_Store_Draft_purchase_rules");
  const even = await fresh("20", variant.id, 4); await confirm(even.req, even.res); assert.equal((await nativeOrder.retrieveOrder(even.draft.id)).is_draft_order, false); const reserved = await reservationsFor(even.draft.id); assert.equal(reserved.length, 1); assert.equal(Number(reserved[0].quantity), 4); record("native_PR_valid_lot_authorizes_before_real_managed_inventory_reservation_and_same_Order_conversion");
  const { setPurchaseMinimumWorkflow } = require("@mantajs/purchase-rules/workflows");
  await setPurchaseMinimumWorkflow(container).run({ input: { scope: "shop", scope_id: "default", currency_code: "eur", amount: "100", expected_version: 0, reason: "Native minimum", request_key: `min-${key}`, actor_id: representative.id } });
  const waived = await container.resolve(Modules.CART).createCarts({ currency_code: "eur", region_id: region.id, customer_id: customer.id }); await core.attachCartContext({ cart_id: waived.id, company_id: company.id, customer_id: customer.id, origin: "store" });
  await setPurchaseMinimumWorkflow(container).run({ input: { scope: "cart", scope_id: waived.id, currency_code: "eur", amount: "0", expected_version: 0, reason: "Native Cart-only waiver", request_key: `waiver-${key}`, actor_id: representative.id } });
  const low = await fresh("20", variant.id, 4); await assert.rejects(() => confirm(low.req, low.res), /Minimum merchandise amount is 100/); assert.equal((await nativeOrder.retrieveOrder(low.draft.id)).is_draft_order, true); assert.equal((await reservationsFor(low.draft.id)).length, 0); record("native_PR_Draft_minimum_ignores_real_Cart_only_waiver_before_stock");
  const companyMinimum = { rule_key: "native_company_minimum", name: "Native Company minimum", kind: "amount", product_id: null, variant_id: null, currency_code: "eur", audience: "companies", audience_ids: [company.id], value: "50", expected_version: 0, reason: "Native targeted minimum", request_key: `company-min-${key}` };
  await writeRule(companyMinimum); await confirm(low.req, low.res); assert.equal((await reservationsFor(low.draft.id)).length, 1); record("native_PR_current_Company_targeted_minimum_applies_to_real_Draft");
  await writeRule({ ...companyMinimum, value: null, expected_version: 1, request_key: `company-min-null-${key}` });
  const feature = core.extensions.list().find((extension: any) => extension.id === "purchase-rules.minimum").feature; await feature.setEnabled(false, { container });
  const disabled = await fresh("20", variant.id, 3); await confirm(disabled.req, disabled.res); assert.equal((await nativeOrder.retrieveOrder(disabled.draft.id)).is_draft_order, false); assert.equal(Number((await reservationsFor(disabled.draft.id))[0].quantity), 3); await feature.setEnabled(true, { container }); record("native_PR_global_disabled_skips_lot_and_minimum_with_real_stock_and_Order");
 }
 const compensatedCount = compensates;
 const interrupted = await fresh("100"); const originalFact = engine.applyCommercialFact;
 engine.applyCommercialFact = async function(input: any, ...rest: any[]) { if (input.fact === "confirmed") throw new Error("synthetic crash after real conversion and receipt commit"); return originalFact.call(this, input, ...rest); };
 try { await assert.rejects(() => confirm(interrupted.req, interrupted.res), error => JSON.stringify(error).includes("synthetic crash")); } finally { engine.applyCommercialFact = originalFact; }
 assert.equal((await nativeOrder.retrieveOrder(interrupted.draft.id)).is_draft_order, false);
 assert.equal((await engine.retrieveProposition(interrupted.p.id)).status, "published"); const beforeFinalization = prepares;
 const originalSalesFact = sales ? await sales.getFactByKey(`order.placed:${interrupted.draft.id}`) : null;
 if (sales) { const successor = await container.resolve(Modules.USER).createUsers({ email: `successor-${key}@example.test`, first_name: "Replacement", last_name: "Representative" }); await sales.setCompanyRepresentative(company.id, successor.id, successor.id); }
 await db.raw("update b2b_proposition set expires_at=? where id=?", [new Date("2020-01-01"), interrupted.p.id]);
 await core.updateBuyers({ id: buyer.id, role: "admin" }); rejectNewAuthorization = true;
 const finalization = await readDraftPlacementAuthorization(container, { company_id: company.id, customer_id: customer.id, draft_order_id: interrupted.draft.id }); assert.equal(finalization.finalization_available, true); assert("order_id" in finalization); assert.equal(finalization.order_id, interrupted.draft.id);
 await confirm(interrupted.req, interrupted.res); assert.equal(interrupted.response().order.id, interrupted.draft.id); assert.equal(prepares, beforeFinalization); assert.equal(compensates, compensatedCount); record("native_crash_after_conversion_finalizes_original_receipts_after_expiry_role_policy_change");
 if (sales) { const finalSalesFact = await sales.getFactByKey(`order.placed:${interrupted.draft.id}`); assert.equal(finalSalesFact.id, originalSalesFact.id); assert.equal(finalSalesFact.responsible_user_id, representative.id); assert.deepEqual(finalSalesFact.representatives, originalSalesFact.representatives); assert.equal(new Date(finalSalesFact.committed_at).toISOString(), new Date(originalSalesFact.committed_at).toISOString()); record("native_Sales_finalization_preserves_original_committed_responsibility_after_reassignment"); }

 const order = await nativeNegotiatedDraft(container, f.draft.id); assert.equal(order.is_draft_order, false); assert.equal(buyer.role, "employee");
 let release!: () => void; const gate = new Promise<void>(resolve => { release = resolve; }); let started = 0; let allInside!: () => void; const ready = new Promise<void>(resolve => { allInside = resolve; });
 const concurrent = Array.from({ length: 4 }, (_, index) => withPropositionLease(container, `native-capacity:${index}`, async () => {
  await withPropositionLease(container, `native-nested:${index}`, async () => { await db.raw("select pg_sleep(0.01)"); if (++started === 4) allInside(); await gate; });
 }));
 let dedicatedPids: number[] = [];
 try {
  await ready;
  dedicatedPids = (await db.raw("select distinct a.pid from pg_stat_activity a join pg_locks l on l.pid=a.pid where a.datname=current_database() and l.locktype='advisory'")).rows.map((row: any) => row.pid); assert.equal(dedicatedPids.length, 4);
  const start = Date.now(); await assert.rejects(() => withPropositionLease(container, "native-capacity:overflow", async () => { throw new Error("must not acquire"); }), { code: "proposition_busy" }); assert(Date.now() - start < 1000);
  await db.raw("select 1"); record("native_work_pool2_progress_four_distinct_nested_leases_and_failfast_admission");
 } finally { release(); await Promise.all(concurrent); }
 let ownerEntered!: () => void, unlock!: () => void; const ownerReady = new Promise<void>(resolve => { ownerEntered = resolve; }), ownerGate = new Promise<void>(resolve => { unlock = resolve; });
 const owner = withPropositionLease(container, "native-shared", async () => { ownerEntered(); await ownerGate; });
 try { await ownerReady; await assert.rejects(() => withPropositionLease(container, "native-shared", async () => { throw new Error("must not enter"); }), { code: "proposition_busy" }); const locked = await db.raw("select count(distinct a.pid) as count from pg_stat_activity a join pg_locks l on l.pid=a.pid where a.datname=current_database() and l.locktype='advisory'"); assert.equal(Number(locked.rows[0].count), 1); record("native_same_resource_waiter_fails_without_releasing_owner"); } finally { unlock(); await owner; }
 const config = container.resolve(ContainerRegistrationKeys.CONFIG_MODULE); const observer = ModulesSdkUtils.createPgConnection({ clientUrl: config.projectConfig.databaseUrl, pool: { min: 0, max: 1 } });
 try { await MedusaModule.onApplicationShutdown(); const remaining = await observer.raw("select count(*) as count from pg_stat_activity where pid=any(?)", [dedicatedPids]); assert.equal(Number(remaining.rows[0].count), 0); await assert.rejects(() => withPropositionLease(container, "after-shutdown", async () => {}), { code: "proposition_busy" }); record("native_application_shutdown_closes_all_dedicated_lease_connections_and_admission"); } finally { await observer.destroy(); }

}
