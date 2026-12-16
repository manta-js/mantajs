import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { asValue } from "@medusajs/framework/awilix";
import { createMedusaContainer, ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import B2BCoreService from "../src/modules/b2b-core/service";
import { prepareCompanyCartDraft, type PrepareCompanyCartDraftInput } from "../src/lib/cart-draft";
// Register the production native createOrder orderCreated/pricing hooks. Neither
// createCompanyDraftOrderWorkflow nor native createOrderWorkflow is replaced.
import "../src/workflows/hooks/context";

/** In-memory module/query boundaries around the real nested workflow engine.
 * No attribution, placement, journal or Order exists before preparation runs.
 * Provenance is captured only when the production orderCreated hook writes it.
 * This proves the workflow DTO contract, not SQL persistence or provider recovery. */
function creationScope(emailOnly: boolean) {
  const container = createMedusaContainer();
  const orders = new Map<string, any>();
  const contexts: any[] = [];
  const placements: any[] = [];
  const journal: any[] = [];
  const transitions: string[] = [];
  const emitted: any[] = [];
  let customerDiscoveries = 0;
  let orderCreations = 0;
  let purchase: any = { state: "open" };
  const company = { id: "company_creation", name: "Creation", slug: "creation", status: "active", currency_code: "eur" };
  const region = { id: "reg_creation", currency_code: "eur", automatic_taxes: false, countries: [{ iso_2: "fr" }] };
  const customer = { id: "buyer_creation", email: "buyer@example.test", has_account: true, groups: [] };
  const selectedCustomer = { id: "buyer_selected", email: "selected-buyer@example.test", has_account: true, groups: [] };
  const customers = [customer, selectedCustomer];
  const customerLookups: string[] = [];
  const buyers = emailOnly ? [] : customers.map(row => ({ company_id: company.id, customer_id: row.id, active: true }));
  const address = { country_code: "fr", city: "Paris", address_1: "1 Example Road", phone: "+33123456789" };
  const variant = { id: "variant_creation", title: "Variant", manage_inventory: false, inventory_items: [], product: { id: "prod_creation", title: "Product", status: "published", discountable: true } };
  const cart = { id: "cart_creation", customer_id: customer.id, region_id: region.id, sales_channel_id: "sc_creation", currency_code: "eur", email: "historical-contact@example.test", metadata: { b2b_context: { company_id: company.id } }, items: [{ variant_id: variant.id, quantity: 2, unit_price: 10 }], shipping_address: address, billing_address: address };
  const matches = (rows: any[], filters: Record<string, unknown> = {}) => rows.filter(row => Object.entries(filters).every(([key, value]) => value === undefined || (Array.isArray(value) ? value.includes(row[key]) : row[key] === value)));
  // Use the real handwritten attachment/binding service too: its repositories
  // are doubled, but provenance null normalization and preservation are not.
  const provenance = new B2BCoreService({
    baseRepository: {
      getFreshManager: () => ({}),
      serialize: async (value: any) => value,
      transaction: async (callback: any) => callback({ execute: async () => [] }),
    },
    event_bus: { emit: async () => {} },
    b2bCompanyService: { list: async () => [company] },
    b2bOrderPlacementService: {
      list: async (filters: any) => matches(placements, filters),
      update: async (rows: any[]) => rows.map(row => Object.assign(placements.find(item => item.id === row.selector.id), structuredClone(row.data))),
    },
    b2bOrderContextService: {
      list: async (filters: any) => matches(contexts, filters),
      create: async (rows: any[]) => rows.map(row => { const stored = { id: `context_${contexts.length}`, ...structuredClone(row) }; contexts.push(stored); return stored; }),
      update: async (rows: any[]) => rows.map(row => Object.assign(contexts.find(item => item.id === row.selector.id), structuredClone(row.data))),
    },
  } as any, { commerce: { mode: "mixed" } });
  const service = {
      listCheckoutAttempts: async () => [],
    retrieveCompany: async () => company,
    getCompanyGroupIds: async () => [],
    listCompanyAddresses: async () => [address],
    listBuyers: async (filters: any) => matches(buyers, filters),
    listCartContexts: async () => [{ cart_id: cart.id, company_id: company.id, customer_id: customer.id }],
    listCartDraftPreparations: async (filters: any) => matches(journal, filters),
    createCartDraftPreparations: async (row: any) => { const stored = structuredClone(row); journal.push(stored); transitions.push(stored.state); return stored; },
    updateCartDraftPreparations: async (row: any) => { const stored = journal.find(item => item.id === row.id); Object.assign(stored, structuredClone(row)); transitions.push(stored.state); return stored; },
    listOrderContexts: async (filters: any) => matches(contexts, filters),
    listOrderPlacements: async (filters: any) => matches(placements, filters),
    createOrderPlacements: async (row: any) => { const stored = { id: `placement_${placements.length}`, ...structuredClone(row), order_id: null }; placements.push(stored); return stored; },
    softDeleteOrderPlacements: async () => { throw Error("successful creation must not compensate its placement"); },
    attachOrderContext: provenance.attachOrderContext.bind(provenance),
    deleteOrderContexts: async () => { throw Error("successful creation must not compensate attribution"); },
    getPurchaseState: async () => purchase,
    holdCart: async (row: any) => { purchase = { ...row, state: "held" }; transitions.push("held"); return { hold: purchase, created: true }; },
    commitHold: async (row: any) => { assert.equal(purchase.holder_ref, row.holder_ref); purchase = { ...purchase, state: "transferred" }; transitions.push("transferred"); },
  };
  container.register({
    b2b_core: asValue(service),
    [Modules.REGION]: asValue({ retrieveRegion: async () => region }),
    [Modules.SALES_CHANNEL]: asValue({ retrieveSalesChannel: async () => ({ id: cart.sales_channel_id }) }),
    [Modules.CUSTOMER]: asValue({
      retrieveCustomer: async (id: string) => {
        customerLookups.push(id);
        const found = customers.find(row => row.id === id);
        assert.ok(found, `unknown Customer ${id}`);
        return structuredClone(found);
      },
      listCustomers: async () => { customerDiscoveries++; return []; },
      createCustomers: async () => { customerDiscoveries++; throw Error("email-only draft must not create a guest Customer"); },
    }),
    [Modules.LOCKING]: asValue({ execute: async (_key: string, callback: () => Promise<unknown>) => callback(), acquire: async () => {}, release: async () => {} }),
    [Modules.PRICING]: asValue({}),
    [Modules.TAX]: asValue({}),
    [Modules.PROMOTION]: asValue({ computeActions: async () => [] }),
    [Modules.ORDER]: asValue({
      createOrders: async (rows: any[]) => rows.map(row => {
        orderCreations++;
        assert.equal(row.is_draft_order, true);
        assert.equal(row.email, "", "native discovery must receive no contact email");
        const stored = { ...structuredClone(row), customer_id: row.customer_id ?? null, items: row.items.map((item: any, i: number) => ({ id: `item_${i}`, tax_lines: [], adjustments: [], ...item })), shipping_methods: [], promotions: [], region, total: 20, created_at: new Date().toISOString() };
        orders.set(stored.id, stored); return stored;
      }),
      updateOrders: async (id: string, patch: any) => Object.assign(orders.get(id), patch),
      deleteOrders: async () => { throw Error("successful creation must not compensate its Order"); },
    }),
    [Modules.EVENT_BUS]: asValue({ emit: async (messages: any) => { emitted.push(...[messages].flat()); }, releaseGroupedEvents: async () => {}, clearGroupedEvents: async () => {} }),
    [ContainerRegistrationKeys.QUERY]: asValue({ graph: async ({ entity, filters = {} }: any) => {
      if (entity === "cart") return { data: [structuredClone(cart)] };
      if (entity === "order_cart") return { data: [] };
      if (entity === "region") return { data: [region] };
      if (entity === "customer") return { data: matches(customers, filters).map(row => structuredClone(row)) };
      if (entity === "variant" || entity === "variants") return { data: [filters.id].flat().includes(variant.id) ? [structuredClone(variant)] : [] };
      if (entity === "order" || entity === "orders") return { data: [...orders.values()].filter(row => [filters.id].flat().includes(row.id)).map(row => structuredClone(row)) };
      throw Error(`Unexpected real-workflow graph entity ${entity}`);
    } }),
    [ContainerRegistrationKeys.REMOTE_QUERY]: asValue(async ({ entryPoint }: any) => { assert.equal(entryPoint, "order_promotion"); return []; }),
    [ContainerRegistrationKeys.LINK]: asValue({ create: async () => {}, dismiss: async () => {} }),
    [ContainerRegistrationKeys.PG_CONNECTION]: asValue({ transaction: async (callback: any) => callback({ raw: async () => ({ rows: [{ acquired: true }] }) }), raw: async (_sql: string, [id]: string[]) => ({ rows: orders.has(id) ? [orders.get(id)] : [] }) }),
    logger: asValue({ info() {}, warn() {}, error() {}, debug() {} }),
  });
  return { container, service, contexts, placements, journal, orders, transitions, emitted, get customerDiscoveries() { return customerDiscoveries; }, get orderCreations() { return orderCreations; }, get purchase() { return purchase; }, customer, selectedCustomer, customerLookups, cart, company };
}

for (const scenario of [
  { name: "copy with Buyer", mode: "copy", emailOnly: false, explicitCustomer: false },
  { name: "transfer with Buyer", mode: "transfer", emailOnly: false, explicitCustomer: false },
  { name: "email-only copy", mode: "copy", emailOnly: true, explicitCustomer: false },
  { name: "email-only transfer", mode: "transfer", emailOnly: true, explicitCustomer: false },
  { name: "copy with explicitly selected Buyer B", mode: "copy", emailOnly: false, explicitCustomer: true },
  { name: "transfer with explicitly selected Buyer B", mode: "transfer", emailOnly: false, explicitCustomer: true },
] as const) {
  test(`fresh ${scenario.name} runs the real native draft workflow through attribution to ready and replays`, async () => {
    const f = creationScope(scenario.emailOnly);
    const expectedCustomer = scenario.emailOnly ? null : scenario.explicitCustomer ? f.selectedCustomer : f.customer;
    const expectedCustomerId = expectedCustomer?.id ?? null;
    const expectedEmail = scenario.explicitCustomer ? f.selectedCustomer.email : f.cart.email;
    const input: PrepareCompanyCartDraftInput = { company_id: f.company.id, cart_id: f.cart.id, actor_id: "merchant_creation", idempotency_key: scenario.name, mode: scenario.mode, ...(scenario.explicitCustomer ? { customer_id: f.selectedCustomer.id } : {}) };
    assert.equal(f.orders.size + f.contexts.length + f.placements.length + f.journal.length, 0);
    const first = await prepareCompanyCartDraft(f.container, input);
    assert.equal(first.preparation.state, "ready");
    assert.equal(first.preparation.snapshot._core_draft_completion_version, 1);
    assert.equal(first.preparation.snapshot.customer_id, expectedCustomerId);
    assert.equal(f.orderCreations, 1);
    assert.equal(f.contexts.length, 1);
    assert.equal(f.placements.length, 1);
    assert.deepEqual(f.contexts.map(({ company_id, order_id, customer_id, origin, placed_by_actor_type, placed_by_actor_id }) => ({ company_id, order_id, customer_id, origin, placed_by_actor_type, placed_by_actor_id })), [{ company_id: f.company.id, order_id: first.draft_order_id, customer_id: expectedCustomerId, origin: "admin", placed_by_actor_type: "user", placed_by_actor_id: input.actor_id }]);
    assert.equal(f.placements[0].order_id, first.draft_order_id);
    assert.equal(f.placements[0].origin, "admin");
    assert.equal(f.placements[0].customer_id, expectedCustomerId);
    // Explicit selection chooses Buyer B and that Buyer's email. Otherwise the
    // source Cart's transaction contact survives its creator's current profile.
    assert.notEqual(f.cart.email, f.customer.email);
    assert.notEqual(f.cart.email, f.selectedCustomer.email);
    assert.equal(first.preparation.snapshot.email, expectedEmail);
    assert.equal(f.orders.get(first.draft_order_id).email, expectedEmail);
    assert.equal(f.orders.get(first.draft_order_id).customer_id, expectedCustomerId);
    assert.equal(f.contexts[0].snapshot.contact_email, expectedEmail);
    assert.equal(f.cart.customer_id, f.customer.id, "selection must not rewrite the source Cart creator");
    if (scenario.explicitCustomer) {
      assert.notEqual(input.customer_id, f.cart.customer_id);
      assert.ok(f.customerLookups.includes(f.selectedCustomer.id));
      assert.ok(!f.customerLookups.includes(f.customer.id), "native creation must use selected Buyer B, not Cart creator A");
    }
    assert.equal(f.customerDiscoveries, 0);
    assert.ok(f.emitted.some(event => event.name === "b2b.draft_order.created"));
    assert.deepEqual(f.transitions, scenario.mode === "transfer" ? ["prepared", "held", "creating", "transferred", "ready"] : ["prepared", "creating", "ready"]);
    // Supported reattachment and native edits cannot replace the original
    // context/placement customer or actor. Test this through the real service.
    await f.service.attachOrderContext({ ...f.contexts[0], placement_id: f.placements[0].id, customer_id: "later_customer", origin: "store", placed_by_actor_type: "customer", placed_by_actor_id: "later_actor" });
    assert.equal(f.contexts[0].customer_id, expectedCustomerId);
    assert.equal(f.contexts[0].origin, "admin");
    assert.equal(f.contexts[0].placed_by_actor_id, input.actor_id);
    assert.equal(f.placements[0].customer_id, expectedCustomerId);
    f.orders.get(first.draft_order_id).customer_id = "later_native_customer";
    f.orders.get(first.draft_order_id).is_draft_order = false;
    const replay = await prepareCompanyCartDraft(f.container, input);
    assert.equal(replay.draft_order_id, first.draft_order_id);
    assert.equal(replay.preparation.state, "ready");
    assert.equal(f.orderCreations, 1);
    assert.equal(f.purchase.state, scenario.mode === "transfer" ? "transferred" : "open");
    assert.ok(!f.transitions.includes("needs_recovery"));
    assert.equal(f.orders.size, 1);
    assert.equal(f.journal.length, 1);
  });
}
