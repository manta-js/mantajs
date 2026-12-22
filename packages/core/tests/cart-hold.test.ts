// T1 CartHold. Written for `npm run test:unit`; NOT EXECUTED in this slice (runner blocked).
// In-memory ORM services follow store-parity.test.ts. DB uniqueness and lock contention
// live in tests/integration/cart-hold.ts.
import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import { MedusaError } from "@medusajs/framework/utils";
import B2BCoreService from "../src/modules/b2b-core/service";
import {
  assertCartPaymentSession,
  assertNativeCartMutable,
  cartHasOrder,
  guardCompanyCartMutation,
  holdCompanyCart,
  requirePurchasableCart,
} from "../src/lib/cart-hold";
import {
  cart as cartRoute,
  addItem,
  item,
  shipping,
  payment,
  promotions,
} from "../src/lib/store";
import {
  taxes,
  updatePaymentSession,
  attachCartCustomer,
  createPaymentCollection,
  assertCartPaymentSession as storeParityPaymentSession,
} from "../src/lib/store-parity";

const rejected =
  (type: string, code?: string) =>
  (error: any): boolean => {
    assert.equal(error.type, type);
    if (code) assert.equal(error.code, code);
    return true;
  };
const conflict = (code: string) => rejected(MedusaError.Types.CONFLICT, code);

const holder = { holder_module: "proposition", holder_ref: "prop_1" };
const foreign = { holder_module: "proposition", holder_ref: "prop_2" };

function holdServiceFixture() {
  const locks: string[] = [];
  const holds: any[] = [];
  const contexts = [
    { cart_id: "cart_A", company_id: "company_A" },
    { cart_id: "cart_B", company_id: "company_B" },
    { cart_id: "cart_G", company_id: "company_ghost" },
  ];
  const companies = [{ id: "company_A" }, { id: "company_B" }];
  const match = (rows: any[], filters: any) =>
    rows.filter((row) =>
      Object.entries(filters).every(([key, value]) => row[key] === value),
    );
  const container: any = {
    baseRepository: {
      getFreshManager: () => ({}),
      serialize: async (value: any) => value,
      transaction: async (callback: any) =>
        callback({
          execute: async (sql: string, params: string[]) => {
            if (sql.includes("pg_advisory_xact_lock")) locks.push(params[0]);
            return [];
          },
          flush: async () => {},
        }),
    },
    event_bus: { emit: async () => {} },
    b2bCompanyService: { list: async (f: any) => match(companies, f) },
    b2bCartContextService: { list: async (f: any) => match(contexts, f) },
    b2bCartHoldService: {
      list: async (f: any) => match(holds, f),
      create: async (data: any[]) => {
        const created = data.map((value, i) => ({
          id: `bchold_${holds.length + i}`,
          created_at: new Date(),
          updated_at: new Date(),
          deleted_at: null,
          ...value,
        }));
        holds.push(...created);
        return created;
      },
      update: async (data: any[]) =>
        data.map(({ selector, data }) =>
          Object.assign(
            holds.find((row) => row.id === selector.id),
            data,
          ),
        ),
    },
  };
  return { service: new B2BCoreService(container, { commerce: { mode: "mixed" } }), holds, locks };
}

test("a Cart without hold is open and exposes no holder", async () => {
  const { service } = holdServiceFixture();
  assert.deepEqual(await service.getPurchaseState("cart_A"), {
    cart_id: "cart_A",
    state: "open",
    company_id: null,
    holder_module: null,
    holder_ref: null,
  });
});

test("holdCart places one pending hold under the Cart lock and returns the explicit DTO", async () => {
  const { service, holds, locks } = holdServiceFixture();
  const { hold, created } = await service.holdCart({
    cart_id: "cart_A",
    company_id: "company_A",
    ...holder,
  });
  assert.equal(created, true);
  assert.deepEqual(locks, ["b2b-cart:cart_A"]);
  assert.deepEqual(Object.keys(hold).sort(), [
    "cart_id",
    "committed_at",
    "company_id",
    "held_at",
    "holder_module",
    "holder_ref",
    "id",
    "released_at",
    "state",
  ]);
  assert.equal(hold.state, "pending");
  assert.equal(holds.length, 1);
  assert.equal((await service.getPurchaseState("cart_A")).state, "held");
});

test("the same holder replays a hold without a second row; another holder gets cart_held", async () => {
  const { service, holds } = holdServiceFixture();
  const first = await service.holdCart({
    cart_id: "cart_A",
    company_id: "company_A",
    ...holder,
  });
  const replay = await service.holdCart({
    cart_id: "cart_A",
    company_id: "company_A",
    ...holder,
  });
  assert.equal(replay.created, false);
  assert.equal(replay.hold.id, first.hold.id);
  await assert.rejects(
    service.holdCart({ cart_id: "cart_A", company_id: "company_A", ...foreign }),
    conflict("cart_held"),
  );
  // Same reference, other module: holder_module is part of ownership.
  await assert.rejects(
    service.holdCart({
      cart_id: "cart_A",
      company_id: "company_A",
      holder_module: "other",
      holder_ref: "prop_1",
    }),
    conflict("cart_held"),
  );
  assert.equal(holds.length, 1);
});

test("holds are refused on foreign, non-B2B or ghost-Company Carts without writing", async () => {
  const { service, holds } = holdServiceFixture();
  await assert.rejects(
    service.holdCart({ cart_id: "cart_B", company_id: "company_A", ...holder }),
    rejected(MedusaError.Types.FORBIDDEN),
  );
  await assert.rejects(
    service.holdCart({ cart_id: "cart_b2c", company_id: "company_A", ...holder }),
    rejected(MedusaError.Types.FORBIDDEN),
  );
  await assert.rejects(
    service.holdCart({
      cart_id: "cart_G",
      company_id: "company_ghost",
      ...holder,
    }),
    rejected(MedusaError.Types.NOT_FOUND),
  );
  await assert.rejects(
    service.holdCart({
      cart_id: "cart_A",
      company_id: "company_A",
      holder_module: "proposition",
      holder_ref: " ",
    }),
    rejected(MedusaError.Types.INVALID_DATA),
  );
  assert.equal(holds.length, 0);
});

test("commit is holder-owned, idempotent and irreversible", async () => {
  const { service, locks } = holdServiceFixture();
  await service.holdCart({ cart_id: "cart_A", company_id: "company_A", ...holder });
  await assert.rejects(
    service.commitHold({ cart_id: "cart_A", ...foreign }),
    conflict("cart_held"),
  );
  const committed = await service.commitHold({ cart_id: "cart_A", ...holder });
  assert.equal(committed.state, "committed");
  assert.ok(committed.committed_at);
  const replay = await service.commitHold({ cart_id: "cart_A", ...holder });
  assert.equal(replay.committed_at, committed.committed_at);
  assert.equal((await service.getPurchaseState("cart_A")).state, "transferred");
  await assert.rejects(
    service.releaseHold({ cart_id: "cart_A", ...holder }),
    conflict("cart_transferred"),
  );
  await assert.rejects(
    service.releaseHold({ cart_id: "cart_A", ...foreign }),
    conflict("cart_transferred"),
  );
  await assert.rejects(
    service.holdCart({ cart_id: "cart_A", company_id: "company_A", ...foreign }),
    conflict("cart_transferred"),
  );
  assert.equal((await service.getPurchaseState("cart_A")).state, "transferred");
  assert.ok(locks.every((key) => key === "b2b-cart:cart_A"));
});

test("release reopens the Cart; only a new hold on the open Cart takes the same row", async () => {
  const { service, holds } = holdServiceFixture();
  await service.holdCart({ cart_id: "cart_A", company_id: "company_A", ...holder });
  await assert.rejects(
    service.releaseHold({ cart_id: "cart_A", ...foreign }),
    conflict("cart_held"),
  );
  const released = await service.releaseHold({ cart_id: "cart_A", ...holder });
  assert.equal(released.state, "released");
  assert.equal(
    (await service.releaseHold({ cart_id: "cart_A", ...holder })).state,
    "released",
  );
  assert.deepEqual(await service.getPurchaseState("cart_A"), {
    cart_id: "cart_A",
    state: "open",
    company_id: null,
    holder_module: null,
    holder_ref: null,
  });
  await assert.rejects(
    service.commitHold({ cart_id: "cart_A", ...holder }),
    conflict("cart_hold_released"),
  );
  // A former or foreign holder cannot address a released hold.
  await assert.rejects(
    service.commitHold({ cart_id: "cart_A", ...foreign }),
    rejected(MedusaError.Types.NOT_FOUND),
  );
  const taken = await service.holdCart({
    cart_id: "cart_A",
    company_id: "company_A",
    ...foreign,
  });
  assert.equal(taken.created, true);
  assert.equal(taken.hold.id, released.id);
  assert.equal(taken.hold.state, "pending");
  assert.equal(taken.hold.released_at, null);
  assert.equal(holds.length, 1);
  await assert.rejects(
    service.releaseHold({ cart_id: "cart_A", ...holder }),
    conflict("cart_held"),
  );
});

test("transitions on a Cart without hold are not found", async () => {
  const { service } = holdServiceFixture();
  await assert.rejects(
    service.commitHold({ cart_id: "cart_A", ...holder }),
    rejected(MedusaError.Types.NOT_FOUND),
  );
  await assert.rejects(
    service.releaseHold({ cart_id: "cart_A", ...holder }),
    rejected(MedusaError.Types.NOT_FOUND),
  );
});

// --- HTTP adapters and helpers -------------------------------------------------

function storeRequest(
  options: {
    state?: "open" | "held" | "transferred";
    member?: boolean;
    cart?: Record<string, any>;
    order_id?: string;
    company_status?: string;
  } = {},
) {
  const {
    state = "open",
    member = true,
    order_id,
    company_status = "active",
  } = options;
  const calls = { purchaseState: 0, holdCart: [] as any[] };
  const cart = {
    id: "cart_A",
    currency_code: "eur",
    items: [{ id: "line_A" }],
    metadata: { b2b_context: { company_id: "company_A" } },
    ...options.cart,
  };
  const b2b = {
    listCheckoutAttempts: async () => [],
    retrieveCompany: async (id: string) => ({
      id,
      status: company_status,
      currency_code: "eur",
    }),
    listBuyers: async ({ customer_id }: any) =>
      member ? [{ company_id: "company_A", customer_id, active: true, role: "member" }] : [],
    listCartContexts: async ({ cart_id }: any) =>
      cart_id === "cart_A" ? [{ cart_id, company_id: "company_A" }] : [],
    getPurchaseState: async (cart_id: string) => {
      calls.purchaseState++;
      return {
        cart_id,
        state,
        company_id: state === "open" ? null : "company_A",
        holder_module: state === "open" ? null : "proposition",
        holder_ref: state === "open" ? null : "prop_secret",
      };
    },
    holdCart: async (input: any) => {
      calls.holdCart.push(input);
      return { hold: { ...input, state: "pending" }, created: true };
    },
  };
  const req: any = {
    method: "GET",
    headers: { "x-manta-company-id": "company_A" },
    params: {
      cart_id: "cart_A",
      line_id: "line_A",
      session_id: "session_A",
    },
    body: {},
    auth_context: { actor_id: "buyer_A" },
    scope: {
      resolve: (name: string) =>
        name === "b2b_core"
          ? b2b
          : name === "customer"
            ? { retrieveCustomer: async (id: string) => ({ id }) }
            : {
                graph: async ({ entity }: any) => ({
                  data:
                    entity === "cart"
                      ? [cart]
                      : entity === "order_cart" && order_id
                        ? [{ order_id }]
                        : [],
                }),
              },
    },
  };
  let output: any;
  const res: any = { json: (value: any) => (output = value) };
  return { req, res, calls, output: () => output };
}

test("reading a held Cart stays available and only exposes the purchase state", async () => {
  const { req, res, output } = storeRequest({ state: "held" });
  await cartRoute(req, res);
  assert.equal(output().cart.id, "cart_A");
  assert.equal(output().cart.b2b_purchase_state, "held");
  assert.doesNotMatch(JSON.stringify(output()), /prop_secret|holder_/);
});

// Bodies are valid where an adapter parses them before the Cart checks.
const mutationAdapters: [
  string,
  (req: any, res: any) => Promise<unknown>,
  string,
  Record<string, unknown>?,
][] = [
  ["cart update", cartRoute, "POST"],
  ["add item", addItem, "POST"],
  ["update item", item, "POST"],
  ["delete item", item, "DELETE"],
  ["shipping", shipping, "POST"],
  ["payment", payment, "POST"],
  ["promotions", promotions, "POST"],
  ["taxes", taxes, "POST"],
  ["payment session", updatePaymentSession, "POST", { client_data: {} }],
  ["customer attachment", attachCartCustomer, "POST"],
  ["payment collection", createPaymentCollection, "POST"],
];

for (const [name, adapter, method, body = {}] of mutationAdapters)
  test(`${name} refuses held and transferred Company Carts before any workflow`, async () => {
    for (const [state, code] of [
      ["held", "cart_held"],
      ["transferred", "cart_transferred"],
    ] as const) {
      const { req, res, output } = storeRequest({ state });
      req.method = method;
      req.body = body;
      await assert.rejects(adapter(req, res), conflict(code));
      assert.equal(output(), undefined);
    }
  });

test("purchase state is only read after Company access: revoked Buyers learn nothing", async () => {
  const { req, calls } = storeRequest({ state: "held", member: false });
  await assert.rejects(
    requirePurchasableCart(req.scope, "company_A", "cart_A", "buyer_A"),
    /Company access/,
  );
  assert.equal(calls.purchaseState, 0);
  const open = storeRequest();
  assert.equal(
    (await requirePurchasableCart(open.req.scope, "company_A", "cart_A", "buyer_A"))
      .id,
    "cart_A",
  );
});

test("native mutator guard checks B2B Carts only", async () => {
  const b2c = storeRequest({ state: "held" });
  await assertNativeCartMutable(b2c.req.scope, { id: "cart_b2c", metadata: {} });
  await assertNativeCartMutable(b2c.req.scope, undefined);
  assert.equal(b2c.calls.purchaseState, 0);
  const bound = storeRequest({ state: "held" });
  await assert.rejects(
    assertNativeCartMutable(bound.req.scope, { id: "cart_A" }),
    conflict("cart_held"),
  );
  // Metadata-only attribution still counts as B2B.
  const tagged = storeRequest({ state: "transferred" });
  await assert.rejects(
    assertNativeCartMutable(tagged.req.scope, {
      id: "cart_meta",
      metadata: { b2b_context: { company_id: "company_A" } },
    }),
    conflict("cart_transferred"),
  );
  const open = storeRequest();
  await assertNativeCartMutable(open.req.scope, { id: "cart_A" });
});

test("an order for the Cart is detected by completion or by the native order link", async () => {
  const none = storeRequest();
  assert.equal(await cartHasOrder(none.req.scope, { id: "cart_A" }), false);
  assert.equal(
    await cartHasOrder(none.req.scope, { id: "cart_A", completed_at: new Date() }),
    true,
  );
  const linked = storeRequest({ order_id: "order_A" });
  assert.equal(await cartHasOrder(linked.req.scope, { id: "cart_A" }), true);
});

test("holdCompanyCart forwards only the hold input after actor checks", async () => {
  const { req, calls } = storeRequest();
  const result = await holdCompanyCart(req.scope, {
    actor: { type: "customer", id: "buyer_A" },
    cart_id: "cart_A",
    company_id: "company_A",
    ...holder,
  });
  assert.equal(result.created, true);
  assert.deepEqual(calls.holdCart, [
    { cart_id: "cart_A", company_id: "company_A", ...holder },
  ]);
});

test("holdCompanyCart refuses revoked Buyers, inconsistent attribution and completed checkouts", async () => {
  const revoked = storeRequest({ member: false });
  await assert.rejects(
    holdCompanyCart(revoked.req.scope, {
      actor: { type: "customer", id: "buyer_A" },
      cart_id: "cart_A",
      company_id: "company_A",
      ...holder,
    }),
    /Company access/,
  );
  const inconsistent = storeRequest({
    cart: { metadata: { b2b_context: { company_id: "company_B" } } },
  });
  await assert.rejects(
    holdCompanyCart(inconsistent.req.scope, {
      actor: { type: "system" },
      cart_id: "cart_A",
      company_id: "company_A",
      ...holder,
    }),
    /attribution is inconsistent/,
  );
  // Retry after a completed checkout: the order exists, the Cart cannot be held.
  for (const completed of [
    storeRequest({ cart: { completed_at: new Date() } }),
    storeRequest({ order_id: "order_A" }),
  ]) {
    await assert.rejects(
      holdCompanyCart(completed.req.scope, {
        actor: { type: "customer", id: "buyer_A" },
        cart_id: "cart_A",
        company_id: "company_A",
        ...holder,
      }),
      conflict("cart_completed"),
    );
    assert.equal(completed.calls.holdCart.length, 0);
  }
  for (const calls of [revoked.calls, inconsistent.calls])
    assert.equal(calls.holdCart.length, 0);
});

// The service only re-checks CartContext ownership and Company existence: the active
// status is holdCompanyCart's contract, for every actor type.
test("holdCompanyCart refuses a suspended Company for Buyers, users and system", async () => {
  for (const actor of [
    { type: "customer", id: "buyer_A" },
    { type: "user", id: "user_A" },
    { type: "system" },
  ] as const) {
    const suspended = storeRequest({ company_status: "suspended" });
    await assert.rejects(
      holdCompanyCart(suspended.req.scope, {
        actor,
        cart_id: "cart_A",
        company_id: "company_A",
        ...holder,
      }),
      /Company access/,
    );
    assert.equal(suspended.calls.holdCart.length, 0);
  }
});

const mutation = {
  company_id: "company_A",
  cart_id: "cart_A",
  customer_id: "buyer_A",
};
const sessionCart = {
  payment_collection: {
    id: "pc_A",
    payment_sessions: [{ id: "session_A" }],
  },
};

test("the locked wrapper guard refuses held, transferred and completed Carts", async () => {
  for (const [state, code] of [
    ["held", "cart_held"],
    ["transferred", "cart_transferred"],
  ] as const)
    await assert.rejects(
      guardCompanyCartMutation(storeRequest({ state }).req.scope, mutation),
      conflict(code),
    );
  await assert.rejects(
    guardCompanyCartMutation(
      storeRequest({ cart: { completed_at: new Date() } }).req.scope,
      mutation,
    ),
    rejected(MedusaError.Types.INVALID_DATA),
  );
  const revoked = storeRequest({ state: "held", member: false });
  await assert.rejects(
    guardCompanyCartMutation(revoked.req.scope, mutation),
    /Company access/,
  );
  assert.equal(revoked.calls.purchaseState, 0);
});

test("the locked wrapper guard checks lines, checkout contact and payment session", async () => {
  const { req } = storeRequest({ cart: sessionCart });
  await assert.rejects(
    guardCompanyCartMutation(req.scope, { ...mutation, line_ids: ["line_X"] }),
    /Line item not in this cart/,
  );
  await assert.rejects(
    guardCompanyCartMutation(req.scope, { ...mutation, checkout_contact: true }),
    /checkout email/,
  );
  for (const payment_session of [
    { id: "session_X" },
    { id: "session_A", collection_id: "pc_X" },
  ])
    await assert.rejects(
      guardCompanyCartMutation(req.scope, { ...mutation, payment_session }),
      /Payment session not found/,
    );
  assert.deepEqual(
    await guardCompanyCartMutation(req.scope, {
      ...mutation,
      line_ids: ["line_A"],
      payment_session: { id: "session_A", collection_id: "pc_A" },
    }),
    { cart_id: "cart_A", payment_collection_id: "pc_A" },
  );
  assert.deepEqual(
    await guardCompanyCartMutation(storeRequest().req.scope, mutation),
    { cart_id: "cart_A", payment_collection_id: null },
  );
  const contact = storeRequest({
    cart: {
      email: "buyer@example.test",
      shipping_address: { phone: "+33100000000" },
    },
  });
  assert.equal(
    (
      await guardCompanyCartMutation(contact.req.scope, {
        ...mutation,
        checkout_contact: true,
      })
    ).cart_id,
    "cart_A",
  );
});

test("store-parity keeps exposing the payment session check", () => {
  assert.equal(storeParityPaymentSession, assertCartPaymentSession);
  assert.equal(
    assertCartPaymentSession(sessionCart, "session_A", "pc_A").id,
    "pc_A",
  );
});
