import assert from "node:assert/strict";
import test from "node:test";
import { MedusaError } from "@medusajs/framework/utils";
import {
  HOLDER_MODULE,
  assertTransferComplete,
  cartFingerprint,
  deterministicDraftId,
  paymentBlocker,
  requestHash,
  storeHistory,
  storePropositionBase,
  toStoreTransfer,
  transferBlockers,
  transferSnapshot, assertSnapshotAddresses,
} from "../../src/negotiation/lib/cart-transfer-policy.ts";
import {
  driveTransfer,
  recoverTransfers,
  startTransfer,
  type StartTransferInput,
  type TransferPorts,
  type TransferRow,
} from "../../src/negotiation/lib/cart-transfer-saga.ts";
import {
  CART_TRANSFERRED,
  cartTransferredEvent,
  type CommercialEventInput,
} from "../../src/modules/b2b-proposition-management/commercial-events.ts";
import {
  adminBody,
  assertCartOpenForCopy,
  assertPropositionTransferComplete,
  storeBody,
  withCartLocks,
} from "../../src/negotiation/lib/cart-transfer.ts";

// ---- In-memory world --------------------------------------------------------
// The fake store enforces what the PostgreSQL service enforces: one live claim per
// Cart, an idempotency scope, and compare-and-set on (operation_version, state).

const LIVE = [
  "started",
  "holding",
  "drafting",
  "drafted",
  "committed",
  "needs_recovery",
  "conflict_detected",
];

const fail = (type: string, code?: string, message = code ?? type): never => {
  throw new MedusaError(type as any, message, code);
};

// Fictive Company address book. Cart addresses reproduce these entries, as Core
// checkout writes them, with their own transaction phones.
const SHIP = {
  first_name: "Alice",
  last_name: "Martin",
  company: "Fictive SARL",
  address_1: "1 rue Fictive",
  address_2: "Batiment B",
  city: "Paris",
  province: "Ile-de-France",
  postal_code: "75000",
  country_code: "fr",
};
const BILL = {
  first_name: "Service",
  last_name: "Comptable",
  company: "Fictive SARL",
  address_1: "2 avenue Test",
  address_2: "BP 12",
  city: "Lyon",
  province: "Rhone",
  postal_code: "69000",
  country_code: "fr",
};
const companyAddresses = () => [
  { id: "caddr_ship", kind: "shipping", ...SHIP, phone: "+33100000099" },
  { id: "caddr_bill", kind: "billing", ...BILL, phone: "+33400000099" },
];

function baseCart(over: Record<string, any> = {}) {
  return {
    id: "cart_1",
    company_id: "comp_1",
    customer_id: "cus_1",
    currency_code: "eur",
    region_id: "reg_1",
    sales_channel_id: "sc_1",
    email: "buyer@example.test",
    items: [
      { id: "item_1", variant_id: "variant_1", quantity: 2, unit_price: 10 },
    ],
    shipping_methods: [{ shipping_option_id: "so_1", amount: 5 }],
    promotions: [],
    shipping_address: { ...SHIP, phone: "+33100000001" },
    billing_address: { ...BILL, phone: "+33400000001" },
    payment_collection: null,
    total: 25,
    shipping_total: 5,
    discount_total: 0,
    ...over,
  };
}

type Hook = () => void | Promise<void>;

function world() {
  const w = {
    rows: new Map<string, TransferRow>(),
    carts: new Map<string, any>([["cart_1", baseCart()]]),
    companies: new Map<string, { status: string }>([
      ["comp_1", { status: "active" }],
      ["comp_2", { status: "active" }],
    ]),
    members: new Set(["comp_1:cus_1", "comp_2:cus_2"]),
    holds: new Map<
      string,
      { holder_module: string; holder_ref: string; committed: boolean }
    >(),
    addresses: companyAddresses() as any[],
    drafts: new Map<
      string,
      {
        id: string;
        transferId: string;
        deleted: boolean;
        customer_id?: string;
        shipping_address?: Record<string, any>;
        billing_address?: Record<string, any>;
      }
    >(),
    orders: new Set<string>(),
    legacy: new Set<string>(),
    propositions: [] as any[],
    messages: [] as any[],
    leased: new Set<string>(),
    // Commercial outbox: recorded rows only, nothing is sent.
    events: [] as CommercialEventInput[],
    seq: 0,
    // Monotonic write clock for updated_at, always before the fixed now().
    tick: 0,
    hooks: {} as Partial<
      Record<
        "hold" | "validate" | "create" | "commit" | "holdCommit" | "finalize",
        Hook
      >
    >,
    createId: null as string | null,
    createError: null as Error | null,
    draftCalls: 0,
  };
  const tails = new Map<string, Promise<void>>();
  async function mutex<T>(key: string, job: () => Promise<T>): Promise<T> {
    const prev = tails.get(key) ?? Promise.resolve();
    let release!: () => void;
    const mine = new Promise<void>((resolve) => (release = resolve));
    tails.set(
      key,
      prev.then(() => mine),
    );
    await prev;
    try {
      return await job();
    } finally {
      release();
    }
  }
  const clone = (row: TransferRow) => structuredClone(row);
  const fence = (row: TransferRow, version: number, from: string[]) => {
    if (row.operation_version !== version)
      fail(MedusaError.Types.CONFLICT, "transfer_fenced");
    if (!from.includes(row.state))
      fail(MedusaError.Types.CONFLICT, "transfer_state_changed");
  };
  const member = (companyId: string, customerId: string) =>
    w.companies.get(companyId)?.status === "active" &&
    w.members.has(`${companyId}:${customerId}`);
  const ours = (cartId: string, t: { id: string }) => {
    const hold = w.holds.get(cartId);
    return hold?.holder_module === HOLDER_MODULE && hold.holder_ref === t.id;
  };
  const touch = (row: TransferRow) => {
    row.updated_at = new Date(Date.parse("2026-11-16T09:00:00Z") + ++w.tick * 1000);
  };
  const RESUMABLE = ["started", "holding", "drafting", "drafted", "committed", "failed"];

  const ports: TransferPorts = {
    store: {
      async findByKey(key) {
        const found = [...w.rows.values()].find(
          (r) =>
            r.company_id === key.company_id &&
            r.actor_type === key.actor_type &&
            r.actor_id === key.actor_id &&
            r.idempotency_key === key.idempotency_key,
        );
        return found ? clone(found) : null;
      },
      async findLive(cartId) {
        const found = [...w.rows.values()].find(
          (r) => r.source_cart_id === cartId && LIVE.includes(r.state),
        );
        return found ? clone(found) : null;
      },
      async retrieve(id) {
        const row = w.rows.get(id);
        if (!row) fail(MedusaError.Types.NOT_FOUND);
        return clone(row!);
      },
      async claim(input) {
        const replay = await ports.store.findByKey(input as any);
        if (replay) {
          if (replay.request_hash !== input.request_hash)
            fail(MedusaError.Types.DUPLICATE_ERROR, "idempotency_key_reused");
          return { transfer: replay, created: false };
        }
        if (await ports.store.findLive(input.source_cart_id))
          fail(MedusaError.Types.CONFLICT, "cart_transfer_active");
        const row = {
          ...(input as any),
          id: `ctr_${++w.seq}`,
          state: "started",
          draft_order_id: null,
          proposition_id: null,
          error_code: null,
          operation_version: 0,
          hold_committed_at: null,
          settled_at: null,
          created_at: new Date("2026-11-16T10:00:00Z"),
        } as TransferRow;
        touch(row);
        w.rows.set(row.id, row);
        return { transfer: clone(row), created: true };
      },
      async takeOver(id) {
        const row = w.rows.get(id)!;
        row.operation_version += 1;
        touch(row);
        return clone(row);
      },
      async advance({ id, version, from, data }) {
        const row = w.rows.get(id)!;
        fence(row, version, from);
        Object.assign(row, data);
        touch(row);
        return clone(row);
      },
      async commit({ id, version, proposition, message }) {
        const row = w.rows.get(id)!;
        fence(row, version, ["drafted"]);
        if (w.propositions.some((p) => p.transfer_id === id))
          fail(MedusaError.Types.CONFLICT, "transfer_proposition_exists");
        const created = {
          ...proposition,
          id: `prop_${w.propositions.length + 1}`,
          transfer_id: id,
        };
        w.propositions.push(created);
        if (message?.text) w.messages.push({ ...message, quote_id: created.id });
        Object.assign(row, {
          state: "committed",
          proposition_id: created.id,
          error_code: null,
        });
        touch(row);
        await w.hooks.commit?.();
        return { transfer: clone(row), proposition: created };
      },
      // Same contract as finalizeCartTransfer: marker + one outbox row, all or nothing.
      async finalize({ id, version, at }) {
        const row = w.rows.get(id)!;
        fence(row, version, ["committed"]);
        if (row.settled_at) return clone(row);
        await w.hooks.finalize?.();
        const event = cartTransferredEvent(row as any);
        if (!w.events.some((e) => e.dedupe_key === event.dedupe_key))
          w.events.push(event);
        row.hold_committed_at = row.hold_committed_at ?? at;
        row.settled_at = at;
        touch(row);
        return clone(row);
      },
      async settleFailed({ id, version, at }) {
        const row = w.rows.get(id)!;
        fence(row, version, ["failed"]);
        if (!row.settled_at) {
          row.settled_at = at;
          touch(row);
        }
        return clone(row);
      },
      // Same contract as takePendingCartTransfers; the SQL itself is proven in integration (j).
      async takePending({ limit, before, at }) {
        const queued = (r: TransferRow) =>
          new Date(r.recovery_queued_at ?? r.updated_at!).getTime();
        const picked = [...w.rows.values()]
          .filter(
            (r) =>
              !r.settled_at &&
              RESUMABLE.includes(r.state) &&
              new Date(r.updated_at!).getTime() < before.getTime(),
          )
          .sort((a, b) => queued(a) - queued(b) || (a.id < b.id ? -1 : 1))
          .slice(0, limit);
        // Only the queue position moves: no touch, no version or state change.
        for (const r of picked) r.recovery_queued_at = at;
        return picked.map(clone);
      },
      async legacyActive(_companyId, cartId) {
        return w.legacy.has(cartId);
      },
    },
    withCartLocks: (cartId, job) => mutex(`cart:${cartId}`, job),
    async withLease(id, job) {
      if (w.leased.has(id)) return { acquired: false };
      w.leased.add(id);
      try {
        return { acquired: true, value: await job() };
      } finally {
        w.leased.delete(id);
      }
    },
    access: {
      async assertActor(actor, companyId) {
        const company = w.companies.get(companyId);
        if (!company) fail(MedusaError.Types.NOT_FOUND);
        if (actor.type === "customer" && !member(companyId, actor.id))
          fail(MedusaError.Types.FORBIDDEN);
        if (company!.status !== "active") fail(MedusaError.Types.FORBIDDEN);
      },
      async loadCart(actor, companyId, cartId) {
        await ports.access.assertActor(actor, companyId);
        const cart = w.carts.get(cartId);
        if (!cart || cart.company_id !== companyId)
          fail(MedusaError.Types.NOT_FOUND);
        if (actor.type === "customer" && cart.customer_id !== actor.id)
          fail(MedusaError.Types.NOT_FOUND);
        return structuredClone(cart);
      },
      async assertParties(t) {
        if (!member(t.company_id, t.customer_id))
          fail(MedusaError.Types.FORBIDDEN);
      },
      async addresses() {
        return structuredClone(w.addresses);
      },
    },
    cart: {
      async load(cartId) {
        return structuredClone(w.carts.get(cartId));
      },
      async hasOrder(cart) {
        return !!cart.completed_at || w.orders.has(cart.id);
      },
      async purchaseState(cartId) {
        const hold = w.holds.get(cartId);
        if (!hold)
          return { state: "open", holder_module: null, holder_ref: null };
        return {
          state: hold.committed ? "transferred" : "held",
          holder_module: hold.holder_module,
          holder_ref: hold.holder_ref,
        };
      },
    },
    holds: {
      async hold(t) {
        if (w.holds.has(t.source_cart_id))
          fail(MedusaError.Types.CONFLICT, "cart_held");
        w.holds.set(t.source_cart_id, {
          holder_module: HOLDER_MODULE,
          holder_ref: t.id,
          committed: false,
        });
        await w.hooks.hold?.();
      },
      async commit(t) {
        await w.hooks.holdCommit?.();
        if (!ours(t.source_cart_id, t))
          fail(MedusaError.Types.NOT_ALLOWED, "hold_not_found");
        w.holds.get(t.source_cart_id)!.committed = true;
      },
      async release(t) {
        const hold = w.holds.get(t.source_cart_id);
        if (hold && ours(t.source_cart_id, t) && !hold.committed)
          w.holds.delete(t.source_cart_id);
      },
    },
    drafts: {
      async validate() {
        await w.hooks.validate?.();
      },
      async find(draftId, transferId) {
        const found =
          w.drafts.get(draftId) ??
          [...w.drafts.values()].find((d) => d.transferId === transferId);
        return found ? { id: found.id, deleted: found.deleted } : null;
      },
      async create(t, draftId) {
        w.draftCalls += 1;
        await w.hooks.create?.();
        if (w.createError) {
          const error = w.createError;
          w.createError = null;
          throw error;
        }
        const id = w.createId ?? draftId;
        // Same address input as the Medusa adapter passes to createDraft.
        const s = t.snapshot;
        w.drafts.set(id, {
          id,
          transferId: t.id,
          deleted: false,
          customer_id: t.customer_id,
          shipping_address: {
            ...s.shipping_address,
            ...(s.shipping_phone ? { phone: s.shipping_phone } : {}),
          },
          billing_address: s.billing_address,
        });
        return { id };
      },
      async snapshot(draftId) {
        return { id: draftId, items: [] };
      },
    },
    now: () => new Date("2026-11-16T10:00:00Z"),
  };
  return { w, ports };
}

const customer = { type: "customer" as const, id: "cus_1" };
const merchant = { type: "user" as const, id: "user_1" };

function input(over: Partial<StartTransferInput> = {}): StartTransferInput {
  return {
    company_id: "comp_1",
    actor: customer,
    cart_id: "cart_1",
    intent: "quote",
    idempotency_key: "key-0000000000000001",
    expected_fingerprint: cartFingerprint(baseCart()),
    ...over,
  };
}

async function rejectsCode(promise: Promise<unknown>, code: string) {
  await assert.rejects(promise, (error: any) => {
    assert.equal(error.code ?? error.type, code);
    return true;
  });
}

const purchase = (env: ReturnType<typeof world>) =>
  env.ports.cart.purchaseState("cart_1");

// ---- Happy paths ------------------------------------------------------------

test("a Buyer transfers a Cart into one native draft and the Cart becomes non-purchasable", async () => {
  const env = world();
  const outcome = await startTransfer(
    env.ports,
    input({ message: "Need a volume price" }),
  );

  assert.equal(outcome.created, true);
  assert.equal(outcome.busy, false);
  const t = outcome.transfer;
  assert.equal(t.state, "committed");
  assert.ok(t.hold_committed_at);
  assert.equal(t.draft_order_id, deterministicDraftId(t.id));
  assert.equal((await purchase(env)).state, "transferred");
  assert.equal(env.w.drafts.size, 1);

  const [p] = env.w.propositions;
  assert.equal(p.id, t.proposition_id);
  assert.equal(p.transfer_id, t.id);
  assert.equal(p.status, "requested");
  assert.equal(p.origin, "customer");
  assert.equal(p.entry_mode, "transfer");
  assert.equal(p.customer_id, "cus_1");
  assert.ok(p.published_snapshot);
  assert.equal(p.history[0].actor_type, "customer");
  assert.equal(p.history[0].actor_id, "cus_1");
  assert.equal(env.w.messages[0].text, "Need a volume price");
});

test("the initiator is independent of the mode and the merchant justification is recorded", async () => {
  const env = world();
  const merchantRun = await startTransfer(
    env.ports,
    input({
      actor: merchant,
      intent: "prepared_order",
      justification: "Phone call, buyer asked for help",
    }),
  );
  const p = env.w.propositions[0];
  assert.equal(merchantRun.transfer.state, "committed");
  assert.equal(p.status, "draft");
  assert.equal(p.origin, "merchant");
  assert.equal(p.intent, "prepared_order");
  assert.equal(p.customer_id, "cus_1", "the Cart owner is the addressee");
  assert.equal(p.published_snapshot, null);
  assert.equal(p.history[0].actor_type, "user");
  assert.equal(p.history[0].justification, "Phone call, buyer asked for help");

  const other = world();
  const buyerRun = await startTransfer(
    other.ports,
    input({ intent: "assistance" }),
  );
  assert.equal(buyerRun.transfer.state, "committed");
  assert.equal(other.w.propositions[0].intent, "assistance");
  assert.equal(other.w.propositions[0].origin, "customer");
});

// ---- Idempotency and concurrency ---------------------------------------------

test("a replay with the same key and body returns the same transfer without a second draft", async () => {
  const env = world();
  const first = await startTransfer(env.ports, input());
  const again = await startTransfer(env.ports, input());
  assert.equal(again.transfer.id, first.transfer.id);
  assert.equal(again.created, false);
  assert.equal(env.w.drafts.size, 1);
  assert.equal(env.w.draftCalls, 1);
  assert.equal(env.w.propositions.length, 1);
});

test("a reused key with another body is refused", async () => {
  const env = world();
  await startTransfer(env.ports, input());
  await rejectsCode(
    startTransfer(env.ports, input({ intent: "assistance" })),
    "idempotency_key_reused",
  );
});

test("the idempotency scope includes the actor: another actor's key is not a replay", () => {
  const body = {
    company_id: "comp_1",
    cart_id: "cart_1",
    intent: "quote" as const,
    expected_fingerprint: "f".repeat(64),
  };
  assert.notEqual(
    requestHash({ ...body, actor: customer }),
    requestHash({ ...body, actor: merchant }),
  );
  // The chosen addressee is part of the request: same key, other Buyer, other hash.
  assert.notEqual(
    requestHash({ ...body, actor: merchant }),
    requestHash({ ...body, actor: merchant, customer_id: "cus_3" }),
  );
  assert.equal(
    requestHash({ ...body, actor: merchant }),
    requestHash({ ...body, actor: merchant, customer_id: null }),
  );
});

test("a double-click converges on one transfer and one draft", async () => {
  const env = world();
  const [a, b] = await Promise.all([
    startTransfer(env.ports, input()),
    startTransfer(env.ports, input()),
  ]);
  assert.equal(a.transfer.id, b.transfer.id);
  assert.deepEqual([a.created, b.created].sort(), [false, true]);
  assert.equal(env.w.rows.size, 1);
  assert.equal(env.w.drafts.size, 1);
  const settled = await driveTransfer(env.ports, a.transfer.id);
  assert.equal(settled.transfer.state, "committed");
});

test("two concurrent keys on one Cart produce a single draft; the loser gets a stable conflict", async () => {
  const env = world();
  const results = await Promise.allSettled([
    startTransfer(env.ports, input({ idempotency_key: "key-aaaaaaaaaaaaaaaa" })),
    startTransfer(
      env.ports,
      input({ actor: merchant, justification: "Desk", idempotency_key: "key-bbbbbbbbbbbbbbbb" }),
    ),
  ]);
  const won = results.filter((r) => r.status === "fulfilled");
  const lost = results.filter((r) => r.status === "rejected") as PromiseRejectedResult[];
  assert.equal(won.length, 1);
  assert.equal(lost.length, 1);
  assert.equal(lost[0].reason.type, MedusaError.Types.CONFLICT);
  assert.ok(
    ["cart_held", "cart_transfer_active", "cart_already_transferred"].includes(
      lost[0].reason.code,
    ),
  );
  assert.equal(env.w.drafts.size, 1);
  assert.equal(env.w.rows.size, 1);
});

// ---- Access ------------------------------------------------------------------

test("a revoked Buyer replaying a key gets 403 and no result", async () => {
  const env = world();
  await startTransfer(env.ports, input());
  env.w.members.delete("comp_1:cus_1");
  await rejectsCode(startTransfer(env.ports, input()), MedusaError.Types.FORBIDDEN);
});

test("a Cart of another Company is a 404 and leaves nothing behind", async () => {
  const env = world();
  env.w.carts.set("cart_2", baseCart({ id: "cart_2", company_id: "comp_2", customer_id: "cus_2" }));
  await rejectsCode(
    startTransfer(
      env.ports,
      input({ actor: merchant, cart_id: "cart_2", justification: "x" }),
    ),
    MedusaError.Types.NOT_FOUND,
  );
  assert.equal(env.w.rows.size, 0);
  assert.equal(env.w.holds.size, 0);
});

test("a Buyer revoked after the hold fails the transfer and frees the Cart", async () => {
  const env = world();
  env.w.hooks.hold = () => {
    env.w.members.delete("comp_1:cus_1");
  };
  const outcome = await startTransfer(env.ports, input());
  assert.equal(outcome.transfer.state, "failed");
  assert.equal(outcome.transfer.error_code, MedusaError.Types.FORBIDDEN);
  assert.equal((await purchase(env)).state, "open");
  assert.equal(env.w.draftCalls, 0);
});

// ---- Eligibility ---------------------------------------------------------------

test("an engaged PSP session refuses the transfer before any claim", async () => {
  const env = world();
  const cart = baseCart({
    payment_collection: { payment_sessions: [{ status: "pending" }] },
  });
  env.w.carts.set("cart_1", cart);
  await rejectsCode(
    startTransfer(env.ports, input({ expected_fingerprint: cartFingerprint(cart) })),
    "cart_payment_engaged",
  );
  assert.equal(env.w.rows.size, 0);
  assert.equal(env.w.holds.size, 0);
});

test("a PSP session opened after the claim fails closed and releases the Cart", async () => {
  const env = world();
  env.w.hooks.hold = () => {
    env.w.carts.get("cart_1").payment_collection = {
      payment_sessions: [{ status: "pending" }],
    };
  };
  const outcome = await startTransfer(env.ports, input());
  assert.equal(outcome.transfer.state, "failed");
  assert.equal(outcome.transfer.error_code, "cart_payment_engaged");
  assert.equal((await purchase(env)).state, "open");
  assert.equal(env.w.draftCalls, 0);
});

test("paymentBlocker fails closed on any session, status or amount that is not clearly unpaid", () => {
  assert.equal(paymentBlocker({}), null);
  assert.equal(
    paymentBlocker({ payment_collection: { payment_sessions: [{ status: "canceled" }], status: "not_paid" } }),
    null,
  );
  assert.equal(
    paymentBlocker({ payment_collection: { payment_sessions: [{ status: "authorized" }] } }),
    "cart_payment_engaged",
  );
  assert.equal(
    paymentBlocker({ payment_collection: { status: "partially_authorized" } }),
    "cart_payment_engaged",
  );
  assert.equal(
    paymentBlocker({ payment_collection: { authorized_amount: { numeric: 5 } } }),
    "cart_payment_engaged",
  );
  assert.equal(
    paymentBlocker({ payment_collection: { captured_amount: "not a number" } }),
    "cart_payment_engaged",
  );
});

test("an open legacy RFQ copy of the Cart refuses the transfer", async () => {
  const env = world();
  env.w.legacy.add("cart_1");
  await rejectsCode(startTransfer(env.ports, input()), "cart_legacy_request_active");
  assert.equal(env.w.rows.size, 0);
});

test("a Cart that changed since the preview is refused", async () => {
  const env = world();
  env.w.carts.get("cart_1").items[0].quantity = 3;
  await rejectsCode(startTransfer(env.ports, input()), "cart_fingerprint_mismatch");
  assert.equal(env.w.rows.size, 0);
});

test("transferBlockers lists stable codes in order", () => {
  assert.deepEqual(
    transferBlockers({
      cart: baseCart({
        shipping_methods: [{ shipping_option_id: "a" }, { shipping_option_id: "b" }],
        items: [],
      }),
      hasOrder: true,
      purchaseState: { state: "held" },
      legacyActive: true,
      liveTransfer: true,
      addresses: [],
    }),
    [
      "cart_completed",
      "cart_held",
      "cart_transfer_active",
      "cart_legacy_request_active",
      "cart_shipping_unsupported",
      "cart_empty",
      "cart_shipping_address_unrecognized",
      "cart_billing_address_unrecognized",
    ],
  );
  assert.deepEqual(
    transferBlockers({
      cart: baseCart(),
      hasOrder: false,
      purchaseState: { state: "open" },
      legacyActive: false,
      liveTransfer: false,
      addresses: companyAddresses(),
    }),
    [],
  );
});

// ---- Addresses -------------------------------------------------------------------

const eligibility = (cart: any) =>
  transferBlockers({
    cart,
    hasOrder: false,
    purchaseState: { state: "open" },
    legacyActive: false,
    liveTransfer: false,
    addresses: companyAddresses(),
  });

test("a Cart address that is not a Company address is refused before any hold or draft", async () => {
  const variants: Array<[string, Record<string, any>, string]> = [
    ["unknown place", { shipping_address: { ...SHIP, address_1: "9 rue Inconnue" } }, "cart_shipping_address_unrecognized"],
    ["other address_2", { shipping_address: { ...SHIP, address_2: "Batiment C" } }, "cart_shipping_address_unrecognized"],
    ["other province", { shipping_address: { ...SHIP, province: "Bretagne" } }, "cart_shipping_address_unrecognized"],
    ["other recipient", { shipping_address: { ...SHIP, last_name: "Durand" } }, "cart_shipping_address_unrecognized"],
    ["billing as shipping", { shipping_address: { ...BILL } }, "cart_shipping_address_unrecognized"],
    ["other billing company", { billing_address: { ...BILL, company: "Autre SAS" } }, "cart_billing_address_unrecognized"],
    ["no billing", { billing_address: null }, "cart_billing_address_unrecognized"],
  ];
  for (const [label, over, code] of variants) {
    const env = world();
    const cart = baseCart(over);
    env.w.carts.set("cart_1", cart);
    assert.deepEqual(eligibility(cart), [code], label);
    await rejectsCode(
      startTransfer(env.ports, input({ expected_fingerprint: cartFingerprint(cart) })),
      code,
    );
    assert.equal(env.w.rows.size, 0, label);
    assert.equal(env.w.holds.size, 0, label);
    assert.equal(env.w.draftCalls, 0, label);
  }
});

test("a recognised address is matched despite case and blanks, and never replaced", () => {
  const cart = baseCart({
    shipping_address: { ...SHIP, country_code: "FR", address_2: " Batiment B ", phone: "" },
  });
  assert.deepEqual(eligibility(cart), []);
  // Missing and empty are the same value, so an absent optional field still matches.
  const company = companyAddresses();
  delete (company[0] as any).address_2;
  assert.deepEqual(
    transferBlockers({
      cart: baseCart({ shipping_address: { ...SHIP, address_2: "" } }),
      hasOrder: false,
      purchaseState: { state: "open" },
      legacyActive: false,
      liveTransfer: false,
      addresses: company,
    }),
    [],
  );
});

test("the draft receives every copied field, transaction phones and billing contact included", async () => {
  const env = world();
  const outcome = await startTransfer(env.ports, input());
  assert.equal(outcome.transfer.state, "committed");
  const draft = env.w.drafts.get(outcome.transfer.draft_order_id!)!;
  assert.deepEqual(draft.shipping_address, { ...SHIP, phone: "+33100000001" });
  assert.deepEqual(draft.billing_address, { ...BILL, phone: "+33400000001" });
  const s = outcome.transfer.snapshot;
  assert.equal(s.shipping_address_id, "caddr_ship");
  assert.equal(s.billing_address_id, "caddr_bill");
  assert.equal(s.shipping_phone, "+33100000001");

  // Without a Cart phone, the Company phone of the matched entry is kept.
  const other = world();
  const cart = baseCart({
    shipping_address: { ...SHIP },
    billing_address: { ...BILL, phone: null },
  });
  other.w.carts.set("cart_1", cart);
  const run = await startTransfer(
    other.ports,
    input({ expected_fingerprint: cartFingerprint(cart) }),
  );
  const copy = other.w.drafts.get(run.transfer.draft_order_id!)!;
  assert.equal(copy.shipping_address!.phone, "+33100000099");
  assert.equal(copy.billing_address!.phone, "+33400000099");
  assert.equal(copy.billing_address!.first_name, "Service");
});

test("a Company address edited after the claim fails the transfer and frees the Cart", async () => {
  const env = world();
  env.w.hooks.hold = () => {
    env.w.addresses[0].address_2 = "Batiment Z";
  };
  const outcome = await startTransfer(env.ports, input());
  assert.equal(outcome.transfer.state, "failed");
  assert.equal(outcome.transfer.error_code, "cart_shipping_address_unrecognized");
  assert.equal((await purchase(env)).state, "open");
  assert.equal(env.w.draftCalls, 0);

  const removed = world();
  removed.w.hooks.hold = () => {
    removed.w.addresses.splice(1, 1);
  };
  const gone = await startTransfer(removed.ports, input());
  assert.equal(gone.transfer.error_code, "cart_billing_address_unrecognized");
  assert.equal(removed.w.draftCalls, 0);
});

// ---- Addressee -------------------------------------------------------------------

test("a merchant addresses the draft to an active colleague when the Cart creator was revoked", async () => {
  const env = world();
  env.w.members.delete("comp_1:cus_1");
  env.w.members.add("comp_1:cus_3");
  // Without a choice the revoked owner is the addressee, and the transfer is refused.
  await rejectsCode(
    startTransfer(env.ports, input({ actor: merchant, justification: "Desk" })),
    MedusaError.Types.FORBIDDEN,
  );
  assert.equal(env.w.rows.size, 0);

  const outcome = await startTransfer(
    env.ports,
    input({
      actor: merchant,
      justification: "Desk",
      customer_id: "cus_3",
      idempotency_key: "key-0000000000000004",
    }),
  );
  const t = outcome.transfer;
  assert.equal(t.state, "committed");
  assert.equal(t.customer_id, "cus_3");
  assert.equal(t.actor_id, "user_1");
  assert.equal(t.snapshot.addressee_customer_id, "cus_3");
  assert.equal(t.snapshot.cart_customer_id, "cus_1", "the creator stays on record");
  assert.equal(t.snapshot.email, "buyer@example.test", "the contact is copied, not replaced");
  const [p] = env.w.propositions;
  assert.equal(p.customer_id, "cus_3");
  assert.equal(p.history[0].customer_id, "cus_3");
  assert.equal(p.history[0].source_cart_customer_id, "cus_1");
  assert.equal(env.w.drafts.get(t.draft_order_id!)!.customer_id, "cus_3");
  assert.equal(env.w.members.has("comp_1:cus_1"), false, "the creator is not reactivated");
  assert.equal(env.w.carts.get("cart_1").customer_id, "cus_1", "the source Cart is untouched");
});

test("an addressee from another Company or revoked is refused before any claim", async () => {
  for (const customerId of ["cus_2", "cus_9"]) {
    const env = world();
    await rejectsCode(
      startTransfer(
        env.ports,
        input({ actor: merchant, justification: "Desk", customer_id: customerId }),
      ),
      MedusaError.Types.FORBIDDEN,
    );
    assert.equal(env.w.rows.size, 0, customerId);
    assert.equal(env.w.holds.size, 0, customerId);
  }
});

test("an addressee revoked after the hold fails the transfer and frees the Cart", async () => {
  const env = world();
  env.w.members.add("comp_1:cus_3");
  env.w.hooks.hold = () => {
    env.w.members.delete("comp_1:cus_3");
  };
  const outcome = await startTransfer(
    env.ports,
    input({ actor: merchant, justification: "Desk", customer_id: "cus_3" }),
  );
  assert.equal(outcome.transfer.state, "failed");
  assert.equal((await purchase(env)).state, "open");
  assert.equal(env.w.draftCalls, 0);
});

test("a Buyer cannot address a transfer to someone else", async () => {
  const env = world();
  env.w.members.add("comp_1:cus_3");
  await rejectsCode(
    startTransfer(env.ports, input({ customer_id: "cus_3" })),
    "transfer_addressee_not_allowed",
  );
  assert.equal(env.w.rows.size, 0);
  // Naming themself is the default, not a different request shape.
  const self = await startTransfer(env.ports, input({ customer_id: "cus_1" }));
  assert.equal(self.transfer.customer_id, "cus_1");

  // The Store body is strict: the field does not exist there.
  const body = {
    cart_id: "cart_1",
    intent: "quote",
    expected_fingerprint: "a".repeat(64),
  };
  assert.equal(storeBody.safeParse(body).success, true);
  assert.equal(storeBody.safeParse({ ...body, customer_id: "cus_3" }).success, false);
  assert.equal(
    adminBody.safeParse({ ...body, justification: "Desk", customer_id: "cus_3" }).success,
    true,
  );
});

test("a commercial refusal before the native call fails the transfer and frees the Cart", async () => {
  const env = world();
  env.w.hooks.validate = () =>
    fail(MedusaError.Types.INVALID_DATA, undefined, "Variant not sold here");
  const outcome = await startTransfer(env.ports, input());
  assert.equal(outcome.transfer.state, "failed");
  assert.equal(outcome.transfer.error_code, MedusaError.Types.INVALID_DATA);
  assert.equal((await purchase(env)).state, "open");
  assert.equal(env.w.draftCalls, 0);
  // The Cart can be transferred again with a new key.
  env.w.hooks.validate = undefined;
  const retry = await startTransfer(
    env.ports,
    input({ idempotency_key: "key-0000000000000002" }),
  );
  assert.equal(retry.transfer.state, "committed");
});

test("a hold refusal fails the claim and frees the Cart for a new attempt", async () => {
  const env = world();
  // Held by another purchase path: refused before any claim.
  env.w.holds.set("cart_1", {
    holder_module: "other",
    holder_ref: "x",
    committed: false,
  });
  await rejectsCode(startTransfer(env.ports, input()), "cart_held");
  assert.equal(env.w.rows.size, 0);

  // A hold that fails after the claim marks the claim failed.
  env.w.holds.clear();
  const realHold = env.ports.holds.hold;
  env.ports.holds.hold = async () =>
    fail(MedusaError.Types.CONFLICT, "cart_held");
  await rejectsCode(startTransfer(env.ports, input()), "cart_held");
  const [row] = env.w.rows.values();
  assert.equal(row.state, "failed");
  assert.equal(row.error_code, "cart_held");
  env.ports.holds.hold = realHold;
  const next = await startTransfer(
    env.ports,
    input({ idempotency_key: "key-0000000000000003" }),
  );
  assert.equal(next.transfer.state, "committed");
});

// ---- Recovery ------------------------------------------------------------------

test("a crash after the native draft was written ends in needs_recovery and keeps the hold", async () => {
  const env = world();
  env.w.hooks.create = () => {
    const [row] = env.w.rows.values();
    const id = deterministicDraftId(row.id);
    env.w.drafts.set(id, { id, transferId: row.id, deleted: false });
  };
  env.w.createError = new Error("connection reset");
  const outcome = await startTransfer(env.ports, input());
  assert.equal(outcome.transfer.state, "needs_recovery");
  assert.equal(outcome.transfer.error_code, "draft_creation_failed");
  assert.equal((await purchase(env)).state, "held");
  assert.equal(env.w.propositions.length, 0);
});

test("a draft found on resume is never trusted: needs_recovery, hold kept, no release", async () => {
  const env = world();
  // Simulate a process death between the native create and the `drafted` write.
  env.w.hooks.create = () => {
    throw Object.assign(new Error("process died"), { simulatedCrash: true });
  };
  await assert.rejects(startTransfer(env.ports, input()));
  const [row] = env.w.rows.values();
  assert.equal(row.state, "drafting");
  const draftId = deterministicDraftId(row.id);
  env.w.drafts.set(draftId, { id: draftId, transferId: row.id, deleted: false });
  env.w.hooks.create = undefined;

  const resumed = await driveTransfer(env.ports, row.id);
  assert.equal(resumed.transfer.state, "needs_recovery");
  assert.equal(resumed.transfer.error_code, "draft_effects_unverified");
  assert.equal(resumed.transfer.draft_order_id, draftId);
  assert.equal((await purchase(env)).state, "held");
  assert.equal(env.w.draftCalls, 1, "no second native create");
});

test("a soft-deleted draft found by its transfer marker is reported, never recreated", async () => {
  const env = world();
  env.w.createError = new Error("timeout");
  await assert.rejects(startTransfer(env.ports, input()));
  const [row] = env.w.rows.values();
  assert.equal(row.state, "drafting");
  assert.equal(row.error_code, "draft_creation_retryable");
  env.w.drafts.set("order_RANDOM", { id: "order_RANDOM", transferId: row.id, deleted: true });

  const resumed = await driveTransfer(env.ports, row.id);
  assert.equal(resumed.transfer.state, "needs_recovery");
  assert.equal(resumed.transfer.error_code, "draft_deleted");
  assert.equal(resumed.transfer.draft_order_id, "order_RANDOM");
});

test("a retryable native failure with no draft written resumes on the next drive", async () => {
  const env = world();
  env.w.createError = new Error("timeout");
  await assert.rejects(startTransfer(env.ports, input()));
  const [row] = env.w.rows.values();
  const resumed = await driveTransfer(env.ports, row.id);
  assert.equal(resumed.transfer.state, "committed");
  assert.ok(resumed.transfer.hold_committed_at);
  assert.equal(env.w.drafts.size, 1);
});

test("a native business refusal after the draft call keeps the Cart held for review", async () => {
  const env = world();
  env.w.createError = new MedusaError(MedusaError.Types.INVALID_DATA, "Shipping option gone");
  const outcome = await startTransfer(env.ports, input());
  assert.equal(outcome.transfer.state, "needs_recovery");
  assert.equal(outcome.transfer.error_code, "draft_input_rejected");
  assert.equal((await purchase(env)).state, "held");
});

test("a native ID that is not honoured is detected and never trusted", async () => {
  const env = world();
  env.w.createId = "order_NATIVE_GENERATED";
  const outcome = await startTransfer(env.ports, input());
  assert.equal(outcome.transfer.state, "needs_recovery");
  assert.equal(outcome.transfer.error_code, "native_id_not_honoured");
  assert.equal(outcome.transfer.draft_order_id, "order_NATIVE_GENERATED");
  assert.equal((await purchase(env)).state, "held");
});

test("a crash between the proposition commit and the hold commit resumes to completion", async () => {
  const env = world();
  let once = true;
  env.w.hooks.holdCommit = () => {
    if (once) {
      once = false;
      throw new Error("process died");
    }
  };
  await assert.rejects(startTransfer(env.ports, input()));
  const [row] = env.w.rows.values();
  assert.equal(row.state, "committed");
  assert.equal(row.hold_committed_at, null);
  assert.equal((await purchase(env)).state, "held");
  assert.throws(
    () => assertTransferComplete({ transfer_id: row.id }, row),
    (error: any) => error.code === "transfer_incomplete",
  );

  const resumed = await driveTransfer(env.ports, row.id);
  assert.ok(resumed.transfer.hold_committed_at);
  assert.equal((await purchase(env)).state, "transferred");
  assert.equal(env.w.propositions.length, 1);
  assert.doesNotThrow(() =>
    assertTransferComplete({ transfer_id: row.id }, resumed.transfer),
  );
});

test("a hold lost before the draft fails the transfer without releasing anything", async () => {
  const env = world();
  env.w.hooks.hold = () => {
    env.w.holds.delete("cart_1");
  };
  const outcome = await startTransfer(env.ports, input());
  assert.equal(outcome.transfer.state, "failed");
  assert.equal(outcome.transfer.error_code, "hold_lost");
  assert.equal(env.w.draftCalls, 0);
});

test("a hold lost after the draft ends in needs_recovery", async () => {
  const env = world();
  env.w.hooks.create = () => {
    env.w.holds.delete("cart_1");
  };
  const outcome = await startTransfer(env.ports, input());
  assert.equal(outcome.transfer.state, "needs_recovery");
  assert.equal(outcome.transfer.error_code, "hold_lost");
  assert.equal(env.w.propositions.length, 0);
});

test("a hold released after the commit is a conflict, not a silent success", async () => {
  const env = world();
  env.w.hooks.commit = () => {
    env.w.holds.delete("cart_1");
  };
  const outcome = await startTransfer(env.ports, input());
  assert.equal(outcome.transfer.state, "conflict_detected");
  assert.equal(outcome.transfer.error_code, "hold_not_found");
});

test("an order placed on the Cart after the commit is a conflict", async () => {
  const env = world();
  env.w.hooks.commit = () => {
    env.w.orders.add("cart_1");
  };
  const outcome = await startTransfer(env.ports, input());
  assert.equal(outcome.transfer.state, "conflict_detected");
  assert.equal(outcome.transfer.error_code, "cart_completed");
  assert.equal((await purchase(env)).state, "held");
});

test("a stale worker is fenced out after a takeover and writes nothing more", async () => {
  const env = world();
  let rowId = "";
  env.w.hooks.create = async () => {
    // Another driver takes over while the first one is inside the native call.
    rowId = [...env.w.rows.keys()][0];
    await env.ports.store.takeOver(rowId);
  };
  const outcome = await startTransfer(env.ports, input());
  assert.equal(outcome.busy, true);
  const row = env.w.rows.get(rowId)!;
  assert.equal(row.state, "drafting", "the stale worker did not advance");
  env.w.hooks.create = undefined;

  const resumed = await driveTransfer(env.ports, rowId);
  assert.equal(resumed.transfer.state, "needs_recovery");
  assert.equal(resumed.transfer.error_code, "draft_effects_unverified");
  assert.equal(env.w.draftCalls, 1);
});

test("a busy lease reports the persisted state without writing", async () => {
  const env = world();
  env.w.createError = new Error("timeout");
  await assert.rejects(startTransfer(env.ports, input()));
  const [row] = env.w.rows.values();
  const version = row.operation_version;
  env.w.leased.add(row.id);
  const outcome = await driveTransfer(env.ports, row.id);
  assert.equal(outcome.busy, true);
  assert.equal(outcome.transfer.state, "drafting");
  assert.equal(env.w.rows.get(row.id)!.operation_version, version);
});

test("settled transfers are not driven again", async () => {
  const env = world();
  const done = await startTransfer(env.ports, input());
  const version = env.w.rows.get(done.transfer.id)!.operation_version;
  await driveTransfer(env.ports, done.transfer.id);
  assert.equal(env.w.rows.get(done.transfer.id)!.operation_version, version);
});

// ---- Recovery worker and commercial outbox ------------------------------------

function seedRow(
  env: ReturnType<typeof world>,
  id: string,
  over: Partial<TransferRow> & { at: string },
) {
  const { at, ...rest } = over;
  const row = {
    id,
    company_id: "comp_1",
    source_cart_id: `cart_${id}`,
    actor_type: "customer",
    actor_id: "cus_1",
    customer_id: "cus_1",
    intent: "quote",
    idempotency_key: `key-seeded-${id}-0000`,
    request_hash: "h",
    cart_fingerprint: "f",
    snapshot: {},
    message: null,
    justification: null,
    state: "failed",
    draft_order_id: null,
    proposition_id: null,
    error_code: "hold_failed",
    operation_version: 0,
    hold_committed_at: null,
    settled_at: null,
    created_at: new Date(at),
    updated_at: new Date(at),
    ...rest,
  } as TransferRow;
  env.w.rows.set(id, row);
  return row;
}

test("a completed transfer records exactly one b2b.cart.transferred row; replays add none", async () => {
  const env = world();
  const done = await startTransfer(env.ports, input({ message: "Hello" }));
  const t = done.transfer;
  assert.ok(t.settled_at);
  assert.equal(env.w.events.length, 1);
  const [event] = env.w.events;
  assert.equal(event.name, CART_TRANSFERRED);
  assert.equal(event.dedupe_key, `${CART_TRANSFERRED}:${t.id}`);
  assert.equal(event.subject_type, "cart_transfer");
  assert.equal(event.subject_id, t.id);
  // Minimal payload: identifiers, real initiator, intent, revision. No snapshot, message,
  // address, price or PSP data.
  assert.deepEqual(event.payload, {
    transfer_id: t.id,
    company_id: "comp_1",
    proposition_id: t.proposition_id,
    source_cart_id: "cart_1",
    initiator: { type: "customer", id: "cus_1" },
    intent: "quote",
    revision: 1,
  });

  await startTransfer(env.ports, input({ message: "Hello" }));
  await driveTransfer(env.ports, t.id);
  const run = await recoverTransfers(env.ports, { graceMs: 0 });
  assert.equal(run.scanned, 0);
  assert.equal(env.w.events.length, 1);
});

test("the outbox initiator is the merchant user when a merchant transfers", async () => {
  const env = world();
  const done = await startTransfer(
    env.ports,
    input({ actor: merchant, intent: "prepared_order", justification: "Phone order" }),
  );
  assert.deepEqual(env.w.events[0].payload.initiator, { type: "user", id: "user_1" });
  assert.equal(env.w.events[0].payload.intent, "prepared_order");
  assert.equal(env.w.events[0].payload.proposition_id, done.transfer.proposition_id);
});

test("a crash after the Core commit and before the final write is finished by the worker with one outbox row", async () => {
  const env = world();
  let once = true;
  env.w.hooks.finalize = () => {
    if (once) {
      once = false;
      throw new Error("database connection lost");
    }
  };
  await assert.rejects(startTransfer(env.ports, input()));
  const [row] = env.w.rows.values();
  assert.equal(row.state, "committed");
  assert.equal(row.hold_committed_at, null);
  assert.equal(row.settled_at, null);
  assert.equal((await purchase(env)).state, "transferred", "Core commit done");
  assert.equal(env.w.events.length, 0);

  const first = await recoverTransfers(env.ports, { graceMs: 0 });
  assert.equal(first.scanned, 1);
  assert.equal(first.settled, 1);
  const after = env.w.rows.get(row.id)!;
  assert.ok(after.hold_committed_at);
  assert.ok(after.settled_at);
  assert.equal(env.w.events.length, 1);
  assert.equal(env.w.propositions.length, 1);

  const second = await recoverTransfers(env.ports, { graceMs: 0 });
  assert.equal(second.scanned, 0);
  assert.equal(env.w.events.length, 1);
});

test("two concurrent workers converge on one draft, one proposition and one outbox row", async () => {
  const env = world();
  env.w.createError = new Error("timeout");
  await assert.rejects(startTransfer(env.ports, input()));
  const [row] = env.w.rows.values();
  assert.equal(row.state, "drafting");

  const [a, b] = await Promise.all([
    recoverTransfers(env.ports, { graceMs: 0 }),
    recoverTransfers(env.ports, { graceMs: 0 }),
  ]);
  assert.deepEqual(a.errors, []);
  assert.deepEqual(b.errors, []);
  assert.ok(a.settled + b.settled >= 1);
  assert.equal(env.w.draftCalls, 2, "one failed call, then exactly one create");
  assert.equal(env.w.drafts.size, 1);
  assert.equal(env.w.propositions.length, 1);
  assert.equal(env.w.events.length, 1);
  assert.equal((await purchase(env)).state, "transferred");
  assert.equal((await recoverTransfers(env.ports, { graceMs: 0 })).scanned, 0);
});

test("the worker stops at needs_recovery: no release, no recreation, never selected again", async () => {
  const env = world();
  env.w.hooks.create = () => {
    throw Object.assign(new Error("process died"), { simulatedCrash: true });
  };
  await assert.rejects(startTransfer(env.ports, input()));
  const [row] = env.w.rows.values();
  const draftId = deterministicDraftId(row.id);
  env.w.drafts.set(draftId, { id: draftId, transferId: row.id, deleted: false });
  env.w.hooks.create = undefined;

  const run = await recoverTransfers(env.ports, { graceMs: 0 });
  assert.equal(run.attention, 1);
  assert.equal(env.w.rows.get(row.id)!.state, "needs_recovery");
  assert.equal((await purchase(env)).state, "held", "hold kept");
  assert.equal(env.w.draftCalls, 1, "no second native create");
  assert.equal(env.w.events.length, 0);

  const version = env.w.rows.get(row.id)!.operation_version;
  const again = await recoverTransfers(env.ports, { graceMs: 0 });
  assert.equal(again.scanned, 0);
  assert.equal(env.w.rows.get(row.id)!.operation_version, version);
  assert.equal((await purchase(env)).state, "held");
});

test("a failed row whose hold was not released yet is released and settled by the worker", async () => {
  const env = world();
  env.w.hooks.validate = () =>
    fail(MedusaError.Types.INVALID_DATA, undefined, "Variant not sold here");
  const realRelease = env.ports.holds.release;
  // Process death between the `failed` write and the hold release.
  env.ports.holds.release = async () => {
    throw new Error("process died");
  };
  await assert.rejects(startTransfer(env.ports, input()));
  const [row] = env.w.rows.values();
  assert.equal(row.state, "failed");
  assert.equal(row.settled_at, null);
  assert.equal((await purchase(env)).state, "held", "Cart still held");
  env.ports.holds.release = realRelease;

  const run = await recoverTransfers(env.ports, { graceMs: 0 });
  assert.equal(run.settled, 1);
  assert.equal((await purchase(env)).state, "open");
  assert.ok(env.w.rows.get(row.id)!.settled_at);
  assert.equal(env.w.draftCalls, 0);
  assert.equal(env.w.events.length, 0, "a failed transfer records no outbox row");

  const next = await recoverTransfers(env.ports, { graceMs: 0 });
  assert.equal(next.scanned, 0);
});

test("a failed row whose Cart is held by another owner is settled without touching that hold", async () => {
  const env = world();
  env.w.hooks.hold = () => {
    env.w.holds.set("cart_1", {
      holder_module: "other",
      holder_ref: "x",
      committed: false,
    });
  };
  const outcome = await startTransfer(env.ports, input());
  assert.equal(outcome.transfer.state, "failed");
  assert.ok(outcome.transfer.settled_at, "settled inline by the drive");
  // An older failed row, left unsettled by the migration, is checked once.
  env.w.rows.get(outcome.transfer.id)!.settled_at = null;

  const run = await recoverTransfers(env.ports, { graceMs: 0 });
  assert.equal(run.settled, 1);
  assert.deepEqual(env.w.holds.get("cart_1"), {
    holder_module: "other",
    holder_ref: "x",
    committed: false,
  });
  assert.equal((await recoverTransfers(env.ports, { graceMs: 0 })).scanned, 0);
});

test("the worker is bounded, oldest first, skips recent and blocked rows, and isolates errors", async () => {
  const env = world();
  seedRow(env, "blocked", { at: "2026-11-16T08:00:00Z", state: "needs_recovery" });
  seedRow(env, "conflict", { at: "2026-11-16T08:00:01Z", state: "conflict_detected" });
  seedRow(env, "old1", { at: "2026-11-16T08:10:00Z" });
  seedRow(env, "old2", { at: "2026-11-16T08:20:00Z" });
  seedRow(env, "old3", { at: "2026-11-16T08:30:00Z" });
  // Touched 15 s ago: left to its in-flight request by the default grace.
  seedRow(env, "recent", { at: "2026-11-16T09:59:45Z" });

  const first = await recoverTransfers(env.ports, { limit: 2 });
  assert.equal(first.scanned, 2);
  assert.ok(env.w.rows.get("old1")!.settled_at);
  assert.ok(env.w.rows.get("old2")!.settled_at);
  assert.equal(env.w.rows.get("old3")!.settled_at, null);

  const realState = env.ports.cart.purchaseState;
  env.ports.cart.purchaseState = async (cartId) => {
    if (cartId === "cart_old3") throw new Error("redis down");
    return realState(cartId);
  };
  const second = await recoverTransfers(env.ports, { limit: 2 });
  assert.equal(second.scanned, 1);
  assert.deepEqual(second.errors, [{ id: "old3", code: "recovery_failed" }]);
  env.ports.cart.purchaseState = realState;

  const third = await recoverTransfers(env.ports, { limit: 2 });
  assert.equal(third.settled, 1);
  assert.equal((await recoverTransfers(env.ports, { limit: 2 })).scanned, 0);
  assert.equal(env.w.rows.get("recent")!.settled_at, null);
  assert.equal(env.w.rows.get("blocked")!.operation_version, 0);
  assert.equal(env.w.rows.get("conflict")!.operation_version, 0);

  const late = await recoverTransfers(env.ports, { graceMs: 0 });
  assert.equal(late.scanned, 1);
  assert.ok(env.w.rows.get("recent")!.settled_at);
});

test("a first batch that stays busy does not starve the rows behind it", async () => {
  const env = world();
  const a = seedRow(env, "busyA", { at: "2026-11-16T08:00:00Z" });
  const b = seedRow(env, "busyB", { at: "2026-11-16T08:10:00Z" });
  seedRow(env, "behind", { at: "2026-11-16T08:20:00Z" });
  // Leases held by live drivers for the whole test: never forced.
  env.w.leased.add("busyA");
  env.w.leased.add("busyB");
  const before = [a, b].map((r) => ({
    version: r.operation_version,
    state: r.state,
    updated_at: r.updated_at,
  }));

  const first = await recoverTransfers(env.ports, { limit: 2 });
  assert.equal(first.scanned, 2);
  assert.equal(first.busy, 2);
  assert.equal(env.w.rows.get("behind")!.settled_at, null);
  for (const [i, r] of [a, b].entries()) {
    const now = env.w.rows.get(r.id)!;
    assert.deepEqual(
      { version: now.operation_version, state: now.state, updated_at: now.updated_at },
      before[i],
      "a busy row keeps its version, state and grace clock",
    );
    assert.ok(now.recovery_queued_at, "but moves to the back of the queue");
  }

  const second = await recoverTransfers(env.ports, { limit: 2 });
  assert.deepEqual(second.errors, []);
  assert.equal(second.settled, 1);
  assert.ok(env.w.rows.get("behind")!.settled_at, "the row behind is resumed");
  assert.equal(env.w.rows.get("busyA")!.operation_version, 0);
  assert.equal(env.w.rows.get("busyB")!.operation_version, 0);

  env.w.leased.clear();
  const third = await recoverTransfers(env.ports, { limit: 2 });
  assert.equal(third.settled, 2);
});

test("a repeated finalization with a later date keeps the first result and one outbox row", async () => {
  const env = world();
  const done = await startTransfer(env.ports, input());
  const first = env.w.rows.get(done.transfer.id)!;
  const settledAt = first.settled_at;
  const committedAt = first.hold_committed_at;
  assert.ok(settledAt);
  assert.equal(env.w.events.length, 1);
  const event = structuredClone(env.w.events[0]);

  const replay = await env.ports.store.finalize({
    id: first.id,
    version: first.operation_version,
    at: new Date("2026-11-16T11:00:00Z"),
  });
  assert.deepEqual(replay.settled_at, settledAt);
  assert.deepEqual(replay.hold_committed_at, committedAt);
  assert.deepEqual(env.w.rows.get(first.id)!.settled_at, settledAt);
  assert.deepEqual(env.w.rows.get(first.id)!.hold_committed_at, committedAt);
  assert.deepEqual(env.w.events, [event]);
});

test("a failed row whose own hold is already committed is flagged, never released or settled", async () => {
  const env = world();
  const row = seedRow(env, "odd", { at: "2026-11-16T08:00:00Z" });
  env.w.holds.set(row.source_cart_id, {
    holder_module: HOLDER_MODULE,
    holder_ref: row.id,
    committed: true,
  });

  const run = await recoverTransfers(env.ports, { graceMs: 0 });
  assert.deepEqual(run.errors, []);
  assert.equal(run.attention, 1);
  assert.equal(run.settled, 0);
  const after = env.w.rows.get(row.id)!;
  assert.equal(after.state, "conflict_detected");
  assert.equal(after.error_code, "failed_hold_committed");
  assert.equal(after.settled_at, null);
  assert.deepEqual(env.w.holds.get(row.source_cart_id), {
    holder_module: HOLDER_MODULE,
    holder_ref: row.id,
    committed: true,
  }, "the Cart stays transferred");
  assert.equal(env.w.events.length, 0);
  assert.equal(env.w.draftCalls, 0);
  assert.equal((await recoverTransfers(env.ports, { graceMs: 0 })).scanned, 0);
});

// ---- Pure policy ---------------------------------------------------------------

test("deterministicDraftId is stable, Medusa-shaped and distinct per transfer", () => {
  const id = deterministicDraftId("ctr_01");
  assert.equal(id, deterministicDraftId("ctr_01"));
  assert.match(id, /^order_[0-9A-F]{26}$/);
  assert.notEqual(id, deterministicDraftId("ctr_02"));
});

test("cartFingerprint ignores ordering and serialisation but not content", () => {
  const cart = baseCart({
    items: [
      { id: "b", variant_id: "v2", quantity: 1, unit_price: 5 },
      { id: "a", variant_id: "v1", quantity: 2, unit_price: 10 },
    ],
  });
  const reordered = baseCart({
    items: [...cart.items].reverse(),
    total: { numeric: 25 },
  });
  assert.equal(cartFingerprint(cart), cartFingerprint(reordered));
  const changed = structuredClone(cart);
  changed.items[0].quantity = 9;
  assert.notEqual(cartFingerprint(cart), cartFingerprint(changed));
});

test("cartFingerprint changes with every copied business field and ignores technical ones", () => {
  const base = baseCart({ promotions: [{ code: "WELCOME" }] });
  const reference = cartFingerprint(base);
  const address = (key: "shipping_address" | "billing_address", field: string, value: unknown) =>
    ({ [key]: { ...base[key], [field]: value } });
  const changes: Array<[string, Record<string, any>]> = [
    ["id", { id: "cart_2" }],
    ["currency", { currency_code: "usd" }],
    ["region", { region_id: "reg_2" }],
    ["sales channel", { sales_channel_id: "sc_2" }],
    ["owner", { customer_id: "cus_3" }],
    ["contact email", { email: "other@example.test" }],
    ["variant", { items: [{ ...base.items[0], variant_id: "variant_2" }] }],
    ["unit price", { items: [{ ...base.items[0], unit_price: 11 }] }],
    ["shipping option", { shipping_methods: [{ shipping_option_id: "so_2", amount: 5 }] }],
    ["shipping amount", { shipping_methods: [{ shipping_option_id: "so_1", amount: 7 }] }],
    ["no shipping method", { shipping_methods: [] }],
    ["promo code", { promotions: [{ code: "OTHER" }] }],
    ["no promo", { promotions: [] }],
    ["total", { total: 26 }],
    ["shipping total", { shipping_total: 6 }],
    ["discount total", { discount_total: 1 }],
    ["no billing", { billing_address: null }],
  ];
  for (const key of ["shipping_address", "billing_address"] as const) {
    for (const field of [...Object.keys(SHIP), "phone"]) {
      changes.push([`${key}.${field}`, address(key, field, "Autre valeur")]);
    }
  }
  for (const [label, over] of changes) {
    assert.notEqual(cartFingerprint({ ...base, ...over }), reference, label);
  }

  const volatile: Array<[string, Record<string, any>]> = [
    ["updated_at", { updated_at: new Date("2026-11-16T11:00:00Z") }],
    ["metadata", { metadata: { seen: true } }],
    ["payment collection", { payment_collection: { id: "paycol_1" } }],
    ["address row ids", {
      shipping_address: { ...base.shipping_address, id: "addr_9", updated_at: "x" },
    }],
    ["line timestamps", { items: [{ ...base.items[0], updated_at: "x", title: "renamed" }] }],
    ["promotion ids", { promotions: [{ code: "WELCOME", id: "promo_9" }] }],
  ];
  for (const [label, over] of volatile) {
    assert.equal(cartFingerprint({ ...base, ...over }), reference, label);
  }
});

// ---- Store exposure ------------------------------------------------------------

test("the Store transfer view is an explicit allowlist", () => {
  const row = {
    id: "ctr_1",
    state: "drafting",
    intent: "quote",
    source_cart_id: "cart_1",
    proposition_id: "prop_1",
    created_at: "2026-11-16T10:00:00Z",
    snapshot: { items: [] },
    operation_version: 3,
    error_code: "draft_creation_retryable",
    justification: "internal",
    draft_order_id: "order_X",
    request_hash: "h",
  };
  const view = toStoreTransfer(row);
  assert.deepEqual(Object.keys(view).sort(), [
    "created_at",
    "id",
    "intent",
    "proposition_id",
    "source_cart_id",
    "status",
  ]);
  assert.equal(view.status, "processing");
  assert.equal(view.proposition_id, null, "no proposition before completion");
  assert.equal(
    toStoreTransfer({ ...row, state: "committed", hold_committed_at: new Date() })
      .proposition_id,
    "prop_1",
  );
  assert.equal(toStoreTransfer({ ...row, state: "conflict_detected" }).status, "needs_attention");
});

test("the Store proposition and history drop internal fields", () => {
  const base = storePropositionBase({
    id: "prop_1",
    status: "requested",
    intent: "quote",
    entry_mode: "transfer",
    transfer_id: "ctr_1",
    history: [],
    published_snapshot: {},
    metadata: { secret: true },
    internal_note: "x",
  });
  assert.deepEqual(Object.keys(base).sort(), ["entry_mode", "id", "intent", "status"]);
  const [entry] = storeHistory([
    {
      action: "transferred",
      revision: 1,
      message: "hello",
      created_at: "t",
      actor_id: "user_1",
      actor_type: "user",
      justification: "internal",
    },
  ]);
  assert.deepEqual(Object.keys(entry).sort(), [
    "action",
    "created_at",
    "message",
    "revision",
    "snapshot",
  ]);
});

test("publish and confirm require a completed transfer; rows without one pass", () => {
  assert.doesNotThrow(() => assertTransferComplete({ transfer_id: null }, null));
  for (const transfer of [
    null,
    { state: "drafted" },
    { state: "committed", hold_committed_at: null },
    { state: "needs_recovery" },
  ])
    assert.throws(
      () => assertTransferComplete({ transfer_id: "ctr_1" }, transfer),
      (error: any) => error.code === "transfer_incomplete",
    );
  assert.doesNotThrow(() =>
    assertTransferComplete(
      { transfer_id: "ctr_1" },
      { state: "committed", hold_committed_at: new Date() },
    ),
  );
});

// ---- Medusa adapter over fake modules -------------------------------------------

function scope(modules: Record<string, any>) {
  return { resolve: (key: string) => modules[key] } as any;
}

test("withCartLocks takes b2b-checkout then cart_id, and a busy Cart is a 409", async () => {
  const keys: string[] = [];
  const locking = {
    execute: async (key: string, job: () => Promise<any>, options: any) => {
      keys.push(key);
      assert.deepEqual(options, { timeout: 30, expire: 120 });
      return job();
    },
  };
  assert.equal(
    await withCartLocks(scope({ locking }), "cart_1", async () => "ok"),
    "ok",
  );
  assert.deepEqual(keys, ["b2b-checkout:cart_1", "cart_1"]);

  const busy = {
    execute: async () => {
      throw new Error("Timed-out acquiring lock");
    },
  };
  await rejectsCode(
    withCartLocks(scope({ locking: busy }), "cart_1", async () => "never"),
    "cart_checkout_in_progress",
  );

  const jobError = new MedusaError(MedusaError.Types.NOT_FOUND, "gone");
  await assert.rejects(
    withCartLocks(scope({ locking }), "cart_1", async () => {
      throw jobError;
    }),
    (error) => error === jobError,
  );
});

test("a legacy RFQ copy is refused on a held, transferred or claimed Cart", async () => {
  const filters: any[] = [];
  const make = (state: string, live: any[] = []) =>
    scope({
      b2b_core: {
        getPurchaseState: async () => ({ state, holder_module: null, holder_ref: null }),
      },
      b2b_proposition_management: {
        listCartTransfers: async (filter: any) => {
          filters.push(filter);
          return live;
        },
      },
    });
  await rejectsCode(assertCartOpenForCopy(make("held"), "cart_1"), "cart_held");
  await rejectsCode(
    assertCartOpenForCopy(make("transferred"), "cart_1"),
    "cart_already_transferred",
  );
  await rejectsCode(
    assertCartOpenForCopy(make("open", [{ id: "ctr_1" }]), "cart_1"),
    "cart_transfer_active",
  );
  await assert.doesNotReject(assertCartOpenForCopy(make("open"), "cart_1"));
  assert.ok(filters.at(-1).state.includes("needs_recovery"));
  assert.ok(!filters.at(-1).state.includes("failed"));
});

test("publish and confirm look up the transfer only for transferred propositions", async () => {
  let lookups = 0;
  const make = (rows: any[]) =>
    scope({
      b2b_proposition_management: {
        listCartTransfers: async () => {
          lookups += 1;
          return rows;
        },
      },
    });
  await assertPropositionTransferComplete(make([]), { transfer_id: null });
  assert.equal(lookups, 0);
  await rejectsCode(
    assertPropositionTransferComplete(make([{ state: "drafted" }]), {
      transfer_id: "ctr_1",
    }),
    "transfer_incomplete",
  );
  await assert.doesNotReject(
    assertPropositionTransferComplete(
      make([{ state: "committed", hold_committed_at: new Date() }]),
      { transfer_id: "ctr_1" },
    ),
  );
});

test("a cart with no delivery address or carrier keeps that explicit absence",()=>{
  const cart=baseCart({shipping_methods:[],shipping_address:null});
  const addresses=companyAddresses();
  const context={cart,addresses,hasOrder:false,purchaseState:{state:"open" as const},legacyActive:false,liveTransfer:false};
  assert.deepEqual(transferBlockers(context),[]);
  const snapshot=transferSnapshot(cart,addresses,{addressee_customer_id:cart.customer_id});
  assert.equal(snapshot.shipping_address,null);
  assert.equal(snapshot.shipping_address_id,null);
  assert.equal(snapshot.shipping_option_id,null);
  assertSnapshotAddresses(snapshot,addresses);
  assert.throws(()=>assertSnapshotAddresses({...snapshot,shipping_option_id:"stale"},addresses));
  assert.deepEqual(transferBlockers({...context,cart:baseCart({shipping_address:null})}),["cart_shipping_address_unrecognized"]);
});

test("cart evidence survives independent repricing without leaking contact or payment details", async () => {
  const env = world();
  const cart = env.w.carts.get("cart_1")!;
  Object.assign(cart.items[0], {
    title: "Training Tee", variant_title: "M", variant_sku: "TEE-M",
    metadata: { private: true }, total: 20,
  });
  const result = await startTransfer(env.ports, input());
  assert.equal(result.transfer.state, "committed");
  const [p] = env.w.propositions;
  cart.items[0].unit_price = 99;
  cart.items[0].title = "Updated name";
  assert.deepEqual(result.transfer.snapshot.items, [{ variant_id: "variant_1", quantity: 2 }]);
  const [original] = storeHistory(p.history, p.origin);
  assert.equal(original.action, "transferred");
  assert.deepEqual(original.snapshot, {
    currency_code: "eur", total: 25, shipping_total: 5, discount_total: 0,
    items: [{ id: "item_1", variant_id: "variant_1", quantity: 2, unit_price: 10,
      total: 20, title: "Training Tee", variant_title: "M", variant_sku: "TEE-M" }],
  });
});

test("buyer timeline starts when shared and only keeps visible revisions", () => {
  const history = [
    { action: "created", created_at: "internal" },
    { action: "editing", message: "private" },
    { action: "published", revision: 1, created_at: "first", snapshot: baseCart() },
    { action: "changes_requested", message: "smaller" },
    { action: "editing" },
    { action: "published", revision: 2, snapshot: baseCart({total:20}) },
    { action: "internal", message: "private" },
  ];
  assert.equal(storePropositionBase({origin:"merchant", history, created_at:"internal"}).created_at, "first");
  const visible = storeHistory(history, "merchant");
  assert.deepEqual(visible.map(e=>e.action), ["published", "changes_requested", "published"]);
  assert.equal(visible[0].snapshot?.["total"], 25);
  assert.equal(visible[2].snapshot?.["total"], 20);
  assert.doesNotMatch(JSON.stringify(visible), /internal|private|customer_id|payment_collection|address|email/);
});
