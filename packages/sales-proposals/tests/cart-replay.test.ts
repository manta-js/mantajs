import {container} from "@medusajs/framework"
import "../src/workflows/core-bridge"
import assert from "node:assert/strict";
import test from "node:test";
import {
  cartDraftIdentity,
  prepareCompanyCartDraft,
  type PrepareCompanyCartDraftInput,
} from "@mantajs/core/lib/cart-draft";
const input: PrepareCompanyCartDraftInput = {
  company_id: "company_a",
  cart_id: "cart_a",
  actor_id: "merchant_a",
  idempotency_key: "attempt_1",
  mode: "copy",
};
function fixture(
  options: {
    busy?: boolean;
    missing_cart?: boolean;
    binding?: boolean;
    operation?: any;
    cart?: any;
    found?: any;
    buyer_active?: boolean;
    attribution?: any[];
    propositions?: any[];
    placements?: any[];
    persisted_order?: any;
    purchase_state?: any;
  } = {},
) {
  const identity = cartDraftIdentity(input),
    calls: string[] = [];
  const cart = {
    id: "cart_a",
    currency_code: "eur",
    region_id: "reg_a",
    sales_channel_id: "sc_a",
    items: [{ variant_id: "variant_a", quantity: 2, unit_price: 10 }],
    ...options.cart,
  };
  const operations: any[] = [];
  const updates: any[] = [];
  const holdTransitions: string[] = [];
  const draft = {
    id: identity.draft_order_id,
    metadata: {
      b2b_core_cart_draft: identity.id,
      b2b_placement: "placement_a",
    },
    promotions: [],
    items: [],
    shipping_methods: [],
    ...options.persisted_order,
  };
  const svc = {
    retrieveCompany: async () => ({
      id: "company_a",
      status: "active",
      currency_code: "eur",
    }),
    listCartContexts: async () =>
      options.binding === false
        ? []
        : [
            {
              cart_id: "cart_a",
              company_id: "company_a",
              customer_id: "buyer_a",
            },
          ],
    listBuyers: async () =>
      options.buyer_active === false
        ? []
        : [{ company_id: "company_a", customer_id: "buyer_a", active: true }],
    listCartDraftPreparations: async () =>
      options.operation ? [options.operation] : [],
    createCartDraftPreparations: async (row: any) => {
      operations.push(row);
      return row;
    },
    updateCartDraftPreparations: async (row: any) => {
      updates.push(row);
      return { ...options.operation, ...row };
    },
    listOrderContexts: async () =>
      options.attribution ?? [{ order_id: identity.draft_order_id, company_id: input.company_id, placed_by_actor_type: "user", placed_by_actor_id: input.actor_id, origin: "admin", customer_id: "buyer_a" }],
    listOrderPlacements: async () =>
      options.placements ?? [{ id: "placement_a", order_id: identity.draft_order_id, company_id: input.company_id, origin: "admin", customer_id: "buyer_a" }],
    holdCart: async () => {
      holdTransitions.push("hold");
      return { hold: { state: "pending" }, created: false };
    },
    commitHold: async () => { holdTransitions.push("commit"); },
    getPurchaseState: async () => options.purchase_state ?? ({ state: "open" }),
  };
  const scope: any = {
    hasRegistration:(key:string)=>key==='b2b_draft_owner',
    resolve: (key: string) => {
      calls.push(key);
      if(key==='b2b_draft_owner')return container.resolve(key);
      if (key === "b2b_core") return svc;
      if (key === "b2b_proposition_management") return {
        listPropositions: async (filters: any) => (options.propositions ?? []).filter(row => Object.entries(filters).every(([key, value]) => row[key] === value)),
      };
      if (key === "locking")
        return {
          execute: async (_key: any, job: any) => {
            if (options.busy) throw new Error("provider lock busy");
            return job();
          },
        };
      if (key === "customer")
        return {
          retrieveCustomer: async (id: string) => ({
            id,
            email: `${id}@example.test`,
          }),
        };
      if (key === "query")
        return {
          graph: async ({ entity }: any) => ({
            data: entity === "cart" && !options.missing_cart
              ? [cart]
              : entity === "order" ? [draft] : [],
          }),
        };
      if (key === "__pg_connection__")
        return {
          transaction: async (job: any) =>
            job({ raw: async () => ({ rows: [{ acquired: true }] }) }),
          raw: async () => ({ rows: options.found ? [options.found] : [] }),
        };
      throw new Error(`Unexpected dependency ${key}`);
    },
  };
  return { scope, calls, operations, updates, holdTransitions, identity };
}
// Boundary regression for the persisted state written by production
// shareCompanyDraft -> finishConfirmation: actor changes, original customer and
// placement do not. This exercises the real CartDraft replay primitive; native
// conversion/confirmation storage is represented by its committed DTOs here.
for (const status of ["confirmed", "cancelled"] as const)
for (const originalCustomer of ["buyer_a", null]) {
  test(`ready transfer survives ${status} commercial confirmation with original customer ${originalCustomer}`, async () => {
    const request = { ...input, mode: "transfer" as const };
    const id = cartDraftIdentity(request);
    const origin = { order_id: id.draft_order_id, company_id: input.company_id, origin: "admin", customer_id: originalCustomer };
    const proposition = { id: "confirmed_offer", company_id: input.company_id, draft_order_id: id.draft_order_id, order_id: id.draft_order_id, status, customer_id: "confirming_buyer", confirmed_by: "confirming_buyer", confirmed_at: new Date("2026-01-01"), revision: 3, history: [{ action: "created", actor_id: input.actor_id, revision: 1 }, { action: "confirmed", actor_id: "confirming_buyer", revision: 3 }] };
    const f = fixture({
      operation: { ...id, actor_id: input.actor_id, state: "ready", snapshot: { customer_id: originalCustomer, _core_draft_completion_version: 1 } },
      found: { id: id.draft_order_id, metadata: { b2b_core_cart_draft: id.id } },
      attribution: [{ ...origin, placed_by_actor_type: "customer", placed_by_actor_id: "confirming_buyer", snapshot: { proposition_id: proposition.id, revision: proposition.revision } }],
      placements: [{ ...origin, id: "placement_a" }],
      propositions: [proposition],
      persisted_order: { is_draft_order: false, customer_id: "confirming_buyer" },
      purchase_state: { state: "transferred", company_id: input.company_id, holder_module: "b2b_core", holder_ref: id.id },
    });
    const result = await prepareCompanyCartDraft(f.scope, request);
    assert.equal(result.draft_order_id, id.draft_order_id);
    assert.equal(result.preparation.state, "ready");
    assert.deepEqual(f.updates, [], "legitimate confirmation must never demote ready to needs_recovery");
    assert.deepEqual(f.holdTransitions, [], "replay must not commit or acquire the transfer hold again");
    assert.deepEqual(f.operations, [], "replay must not create another preparation");
  });
}

for (const defect of [
  { name: "no committed proposition", missing: true },
  { name: "another Company", proposition: { company_id: "another_company" } },
  { name: "another draft", proposition: { draft_order_id: "another_draft" } },
  { name: "another converted order", proposition: { order_id: "another_order" } },
  { name: "unconfirmed status", proposition: { status: "published" } },
  { name: "another confirming actor", proposition: { confirmed_by: "another_buyer" } },
  { name: "no confirmation date", proposition: { confirmed_at: null } },
  { name: "another revision", proposition: { revision: 4 } },
  { name: "no committed history", proposition: { history: [] } },
  { name: "another history actor", proposition: { history: [{ action: "confirmed", actor_id: "another_buyer", revision: 3 }] } },
  { name: "another history revision", proposition: { history: [{ action: "confirmed", actor_id: "confirming_buyer", revision: 2 }] } },
  { name: "unrelated context link", context: { snapshot: { proposition_id: "another_offer", revision: 3 } } },
  { name: "original context customer replaced", context: { customer_id: "confirming_buyer" } },
  { name: "original context origin replaced", context: { origin: "store" } },
  { name: "original placement customer replaced", placement: { customer_id: "confirming_buyer" } },
  { name: "original placement origin replaced", placement: { origin: "store" } },
] as const) {
  test(`ready replay rejects a customer actor with ${defect.name} despite converted order metadata`, async () => {
    const id = cartDraftIdentity(input);
    const origin = { order_id: id.draft_order_id, company_id: input.company_id, origin: "admin", customer_id: "buyer_a" };
    const proposition = { id: "confirmed_offer", company_id: input.company_id, draft_order_id: id.draft_order_id, order_id: id.draft_order_id, status: "confirmed", confirmed_by: "confirming_buyer", confirmed_at: new Date("2026-01-01"), revision: 3, history: [{ action: "confirmed", actor_id: "confirming_buyer", revision: 3 }], ...("proposition" in defect ? defect.proposition : {}) };
    const f = fixture({
      operation: { ...id, state: "ready", snapshot: { customer_id: "buyer_a", _core_draft_completion_version: 1 } },
      found: { id: id.draft_order_id, metadata: { b2b_core_cart_draft: id.id } },
      attribution: [{ ...origin, placed_by_actor_type: "customer", placed_by_actor_id: "confirming_buyer", snapshot: { proposition_id: proposition.id, revision: 3 }, ...("context" in defect ? defect.context : {}) }],
      placements: [{ ...origin, id: "placement_a", ...("placement" in defect ? defect.placement : {}) }],
      propositions: "missing" in defect ? [] : [proposition],
      persisted_order: { is_draft_order: false, customer_id: "confirming_buyer" },
    });
    await assert.rejects(() => prepareCompanyCartDraft(f.scope, input),
      (cause: any) => cause.type === "conflict" && cause.code === "cart_draft_needs_recovery");
    assert.equal(f.updates.at(-1)?.state, "needs_recovery");
    assert.deepEqual(f.holdTransitions, []);
    assert.deepEqual(f.operations, []);
  });
}

test("replay during linked confirmation refuses without demoting ready or committing its hold again", async () => {
  const request = { ...input, mode: "transfer" as const };
  const id = cartDraftIdentity(request);
  const origin = { order_id: id.draft_order_id, company_id: input.company_id, origin: "admin", customer_id: "buyer_a" };
  const proposition: any = { id: "confirming_offer", company_id: input.company_id, draft_order_id: id.draft_order_id, order_id: null, status: "published", confirmed_by: null, confirmed_at: null, revision: 3 };
  const f = fixture({
    operation: { ...id, state: "ready", snapshot: { customer_id: "buyer_a", _core_draft_completion_version: 1 } },
    found: { id: id.draft_order_id, metadata: { b2b_core_cart_draft: id.id } },
    attribution: [{ ...origin, placed_by_actor_type: "customer", placed_by_actor_id: "confirming_buyer", snapshot: { proposition_id: "confirming_offer", revision: 3 } }],
    placements: [{ ...origin, id: "placement_a" }],
    propositions: [proposition],
    persisted_order: { is_draft_order: false, customer_id: "confirming_buyer" },
    purchase_state: { state: "transferred", company_id: input.company_id, holder_module: "b2b_core", holder_ref: id.id },
  });
  await assert.rejects(() => prepareCompanyCartDraft(f.scope, request),
    (cause: any) => cause.type === "conflict" && cause.code === "cart_draft_confirmation_in_progress");
  assert.deepEqual(f.updates, []);
  assert.deepEqual(f.holdTransitions, []);
  assert.deepEqual(f.operations, []);
  Object.assign(proposition, { status: "confirmed", order_id: id.draft_order_id,
    confirmed_by: "confirming_buyer", confirmed_at: new Date("2026-01-01"),
    history: [{ action: "confirmed", actor_id: "confirming_buyer", revision: 3 }] });
  const replay = await prepareCompanyCartDraft(f.scope, request);
  assert.equal(replay.draft_order_id, id.draft_order_id);
  assert.equal(replay.preparation.state, "ready");
  assert.deepEqual(f.updates, []);
  assert.deepEqual(f.holdTransitions, []);
  assert.deepEqual(f.operations, []);
});
