import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils";
import { createProductsWorkflow } from "@medusajs/medusa/core-flows";
const {
  medusaTransferPorts,
  assertCartOpenForCopy,
} = require("@mantajs/core/negotiation/lib/cart-transfer");
const { startTransfer, driveTransfer, recoverTransfers } = require(
  "@mantajs/core/negotiation/lib/cart-transfer-saga",
);
const { cartFingerprint, deterministicDraftId, transferSnapshot } = require(
  "@mantajs/core/negotiation/lib/cart-transfer-policy",
);
const { createDraft } = require("@mantajs/core/negotiation/lib/commerce");

/** Checks the native points the Cart transfer relies on, against real PostgreSQL and
 * the configured locking provider. Nothing is proven until this has run and its receipt
 * is filed. Synthetic data on a local disposable database only. Run with `medusa exec`
 * from the demo backend; nothing here is mocked. The Cart addresses reproduce the
 * Company entries field by field, as the transfer requires. */
export default async function ({ container }: any) {
  const dbUrl = new URL(process.env.DATABASE_URL!);
  assert.equal(dbUrl.hostname, "127.0.0.1");
  assert.equal(dbUrl.pathname, "/medusa_proposition_cart_transfer");
  const db = container.resolve(ContainerRegistrationKeys.PG_CONNECTION);
  const core = container.resolve("b2b_core");
  const svc = container.resolve("b2b_proposition_management");
  const ports = medusaTransferPorts(container);
  const checks: Record<string, unknown> = {};

  const [region] = await container.resolve(Modules.REGION).createRegions([
    { name: "Synthetic transfer EU", currency_code: "eur", countries: ["fr"] },
  ]);
  const [channel] = await container
    .resolve(Modules.SALES_CHANNEL)
    .createSalesChannels([{ name: "Synthetic transfer B2B" }]);
  const [profile] = await container
    .resolve(Modules.FULFILLMENT)
    .createShippingProfiles([
      { name: "Synthetic transfer profile", type: "default" },
    ]);
  const {
    result: [product],
  } = await createProductsWorkflow(container).run({
    input: {
      products: [
        {
          title: "Synthetic transfer widget",
          status: "published",
          shipping_profile_id: profile.id,
          sales_channels: [{ id: channel.id }],
          options: [{ title: "Size", values: ["One"] }],
          variants: [
            {
              title: "One",
              sku: "SYN-XFER-1",
              manage_inventory: false,
              options: { Size: "One" },
              prices: [{ amount: 10, currency_code: "eur" }],
            },
          ],
        },
      ],
    },
  });
  const variant = product.variants[0];

  await db.raw(
    "insert into b2b_company(id,name,slug) values ('xfer_company','Synthetic transfer','synthetic-transfer')",
  );
  const shipping = {
    first_name: "Ada",
    last_name: "Synthetic",
    company: "Synthetic transfer",
    address_1: "2 Synthetic Street",
    city: "Paris",
    postal_code: "75002",
    country_code: "fr",
    phone: "0100000000",
  };
  const billing = { ...shipping, address_1: "1 Synthetic Street", postal_code: "75001" };
  await db.raw(
    `insert into b2b_company_address(id,company_id,kind,label,is_default_shipping,first_name,last_name,company,address_1,city,postal_code,country_code,phone)
     values ('xfer_ship','xfer_company','shipping','Depot',true,?,?,?,?,?,?,?,?),
            ('xfer_bill','xfer_company','billing','Head office',false,?,?,?,?,?,?,?,?)`,
    [...Object.values(shipping), ...Object.values(billing)],
  );
  await db.raw(
    "insert into customer(id,email) values ('xfer_customer','xfer@example.test')",
  );
  await db.raw(
    "insert into b2b_buyer(id,company_id,customer_id,active) values ('xfer_buyer','xfer_company','xfer_customer',true)",
  );

  async function fixture() {
    const cart = await container.resolve(Modules.CART).createCarts({
      currency_code: "eur",
      region_id: region.id,
      sales_channel_id: channel.id,
      customer_id: "xfer_customer",
      email: "xfer@example.test",
      shipping_address: shipping,
      billing_address: billing,
      metadata: { b2b_context: { company_id: "xfer_company" } },
      items: [
        {
          variant_id: variant.id,
          title: "Synthetic transfer widget",
          quantity: 2,
          unit_price: 10,
        },
      ],
    });
    await db.raw(
      "insert into b2b_cart_context(id,cart_id,company_id,customer_id,origin) values (?,?,'xfer_company','xfer_customer','store')",
      ["ctx_" + cart.id, cart.id],
    );
    return cart;
  }
  const count = async (sql: string, bindings: unknown[]) =>
    Number((await db.raw(sql, bindings)).rows[0].count);
  const draftsFor = (transferId: string) =>
    count(
      `select count(*) from "order" where metadata->>'b2b_transfer_id' = ?`,
      [transferId],
    );
  const settle = (promise: Promise<any>) =>
    promise.then(
      (value: any) => ({ value }),
      (error: any) => ({ error }),
    );

  // (a) createOrderWorkflow keeps the server-derived ID, and a second create with the
  // same ID fails without a second row and without compensating away the first one.
  const probeCart = await fixture();
  const addresses = await ports.access.addresses("xfer_company");
  const probeSnapshot = transferSnapshot(
    await ports.cart.load(probeCart.id),
    addresses,
    { addressee_customer_id: "xfer_customer" },
  );
  const probeInput = {
    ...probeSnapshot,
    customer_id: "xfer_customer",
    origin: "admin",
  };
  // Same internal address input as the transfer adapter (drafts.create).
  const probeAddresses = {
    shipping: probeSnapshot.shipping_address,
    billing: probeSnapshot.billing_address,
  };
  const probeId = deterministicDraftId("xfer_probe");
  const draft = await createDraft(container, "xfer_company", probeInput, "xfer_user", {
    id: probeId,
    transferId: "xfer_probe",
    cleanup: false,
    addresses: probeAddresses,
  });
  assert.equal(draft.id, probeId);
  // The native draft keeps every copied address field, billing contact included.
  const nativeDraft = await container
    .resolve(Modules.ORDER)
    .retrieveOrder(probeId, { relations: ["shipping_address", "billing_address"] });
  for (const [kind, expected] of [
    ["shipping_address", { ...shipping }],
    ["billing_address", { ...billing }],
  ] as const) {
    for (const [field, value] of Object.entries(expected))
      assert.equal(nativeDraft[kind]?.[field], value, `${kind}.${field}`);
  }
  const [stored] = (
    await db.raw(
      `select is_draft_order, status, metadata->>'b2b_transfer_id' as marker from "order" where id = ?`,
      [probeId],
    )
  ).rows;
  assert.equal(stored.is_draft_order, true);
  assert.equal(stored.marker, "xfer_probe");
  const again: any = await settle(
    createDraft(container, "xfer_company", probeInput, "xfer_user", {
      id: probeId,
      transferId: "xfer_probe",
      cleanup: false,
      addresses: probeAddresses,
    }),
  );
  assert.ok(again.error, "a second create with the same ID must fail");
  assert.equal(await draftsFor("xfer_probe"), 1);
  assert.equal(
    await count(
      `select count(*) from "order" where id = ? and deleted_at is null`,
      [probeId],
    ),
    1,
  );
  checks.native_id = {
    honoured: true,
    addresses_copied: true,
    duplicate_error: again.error?.code ?? again.error?.type ?? "error",
    rows: 1,
  };

  // (b) Recovery lookup by ID, by marker, and through a soft delete.
  assert.deepEqual(await ports.drafts.find(probeId, "xfer_none"), {
    id: probeId,
    deleted: false,
  });
  assert.deepEqual(
    await ports.drafts.find(deterministicDraftId("xfer_other"), "xfer_probe"),
    { id: probeId, deleted: false },
  );
  assert.equal(
    await ports.drafts.find(deterministicDraftId("xfer_none"), "xfer_none"),
    null,
  );
  await container.resolve(Modules.ORDER).softDeleteOrders([probeId]);
  assert.deepEqual(await ports.drafts.find(probeId, "xfer_probe"), {
    id: probeId,
    deleted: true,
  });
  checks.draft_lookup = { by_id: true, by_marker: true, soft_deleted: true };

  // (c) The lease is exclusive across connections and freed by commit.
  const inner = await ports.withLease("xfer_lease", () =>
    ports.withLease("xfer_lease", async () => "second"),
  );
  assert.deepEqual(inner, { acquired: true, value: { acquired: false } });
  assert.deepEqual(
    await ports.withLease("xfer_lease", async () => "after"),
    { acquired: true, value: "after" },
  );
  checks.lease = { exclusive: true, released_on_commit: true };

  // (d) Claims, the partial unique index and fencing in the module service.
  const claim = (key: string) => ({
    company_id: "xfer_company",
    source_cart_id: "xfer_claim_cart",
    actor_type: "customer",
    actor_id: "xfer_customer",
    customer_id: "xfer_customer",
    intent: "quote",
    idempotency_key: key,
    request_hash: `hash-${key}`,
    cart_fingerprint: "0".repeat(64),
    snapshot: {},
  });
  const [first, second] = await Promise.all([
    svc.claimCartTransfer(claim("claim-key-aaaaaaaa")),
    svc.claimCartTransfer(claim("claim-key-aaaaaaaa")),
  ]);
  assert.equal(first.transfer.id, second.transfer.id);
  assert.deepEqual([first.created, second.created].sort(), [false, true]);
  const reused: any = await settle(
    svc.claimCartTransfer({ ...claim("claim-key-aaaaaaaa"), request_hash: "other" }),
  );
  assert.equal(reused.error?.code, "idempotency_key_reused");
  const other: any = await settle(svc.claimCartTransfer(claim("claim-key-bbbbbbbb")));
  assert.equal(other.error?.code, "cart_transfer_active");
  const duplicate: any = await settle(
    db.raw(
      `insert into b2b_cart_transfer(id,company_id,source_cart_id,actor_type,actor_id,customer_id,intent,idempotency_key,request_hash,cart_fingerprint,snapshot)
       values ('xfer_raw','xfer_company','xfer_claim_cart','user','xfer_user','xfer_customer','quote','raw-key','raw',?,'{}')`,
      ["0".repeat(64)],
    ),
  );
  assert.equal(duplicate.error?.code, "23505");
  const taken = await svc.takeOverCartTransfer(first.transfer.id);
  assert.equal(taken.operation_version, first.transfer.operation_version + 1);
  const stale: any = await settle(
    svc.advanceCartTransfer({
      id: taken.id,
      version: first.transfer.operation_version,
      from: ["started"],
      data: { state: "holding" },
    }),
  );
  assert.equal(stale.error?.code, "transfer_fenced");
  const failed = await svc.advanceCartTransfer({
    id: taken.id,
    version: taken.operation_version,
    from: ["started"],
    data: { state: "failed", error_code: "synthetic" },
  });
  assert.equal(failed.state, "failed");
  const reclaimed = await svc.claimCartTransfer(claim("claim-key-cccccccc"));
  assert.equal(reclaimed.created, true);
  checks.service = {
    same_key_concurrent: "one row",
    key_reused: reused.error.code,
    second_key: other.error.code,
    unique_index: duplicate.error.code,
    stale_writer: stale.error.code,
    failed_frees_cart: true,
  };

  // (e) Full transfer: two concurrent keys on one Cart give one draft and one
  // committed hold; a replay creates nothing; legacy copies are refused afterwards.
  const cart = await fixture();
  const fingerprint = cartFingerprint(await ports.cart.load(cart.id));
  const start = (key: string) =>
    startTransfer(ports, {
      company_id: "xfer_company",
      actor: { type: "customer", id: "xfer_customer" },
      cart_id: cart.id,
      intent: "quote",
      idempotency_key: key,
      expected_fingerprint: fingerprint,
      message: "Synthetic request",
    });
  const raced = await Promise.all([
    settle(start("race-key-aaaaaaaaaaaa")),
    settle(start("race-key-bbbbbbbbbbbb")),
  ]);
  const won = raced.filter((r: any) => r.value);
  const lost: any[] = raced.filter((r: any) => r.error);
  assert.equal(won.length, 1, JSON.stringify(lost.map((r) => r.error?.message)));
  assert.equal(lost.length, 1);
  assert.ok(
    [
      "cart_checkout_in_progress",
      "cart_transfer_active",
      "cart_held",
      "cart_already_transferred",
    ].includes(lost[0].error.code),
    lost[0].error.code,
  );
  const transfer = (won[0] as any).value.transfer;
  assert.equal(transfer.state, "committed");
  assert.ok(transfer.hold_committed_at);
  assert.equal(transfer.draft_order_id, deterministicDraftId(transfer.id));
  assert.equal(await draftsFor(transfer.id), 1);
  assert.equal((await core.getPurchaseState(cart.id)).state, "transferred");
  const [proposition] = await svc.listPropositions({ transfer_id: transfer.id });
  assert.equal(proposition.entry_mode, "transfer");
  assert.equal(proposition.draft_order_id, transfer.draft_order_id);
  const winnerKey = transfer.idempotency_key;
  const replay = await start(winnerKey);
  assert.equal(replay.created, false);
  assert.equal(replay.transfer.id, transfer.id);
  assert.equal(await draftsFor(transfer.id), 1);
  assert.equal((await driveTransfer(ports, transfer.id)).transfer.state, "committed");
  const copy: any = await settle(
    ports.withCartLocks(cart.id, () => assertCartOpenForCopy(container, cart.id)),
  );
  assert.equal(copy.error?.code, "cart_already_transferred");
  checks.transfer = {
    concurrent_keys: { committed: 1, refused: lost[0].error.code },
    drafts: 1,
    purchase_state: "transferred",
    replay_created: false,
    legacy_copy: copy.error.code,
  };

  // (f) A crash after the native write: the real draft is found, the transfer stops
  // at needs_recovery, the hold stays and no second draft is created on resume.
  const crashCart = await fixture();
  const crashing = {
    ...ports,
    drafts: {
      ...ports.drafts,
      async create(t: any, draftId: string) {
        await ports.drafts.create(t, draftId);
        throw new Error("synthetic crash after native write");
      },
    },
  };
  const crashed = await startTransfer(crashing, {
    company_id: "xfer_company",
    actor: { type: "customer", id: "xfer_customer" },
    cart_id: crashCart.id,
    intent: "assistance",
    idempotency_key: "crash-key-aaaaaaaaaaa",
    expected_fingerprint: cartFingerprint(await ports.cart.load(crashCart.id)),
  });
  assert.equal(crashed.transfer.state, "needs_recovery");
  assert.equal((await core.getPurchaseState(crashCart.id)).state, "held");
  const resumed = await driveTransfer(ports, crashed.transfer.id);
  assert.equal(resumed.transfer.state, "needs_recovery");
  assert.equal(await draftsFor(crashed.transfer.id), 1);
  assert.equal(
    (await svc.listPropositions({ transfer_id: crashed.transfer.id })).length,
    0,
  );
  checks.recovery = {
    state: "needs_recovery",
    error_code: crashed.transfer.error_code,
    purchase_state: "held",
    drafts: 1,
  };

  // (g) The completed transfer from (e) has exactly one outbox row, written with its
  // final marker; replays and a direct second finalize add none. Nothing is sent.
  const eventsFor = (transferId: string) =>
    svc.listCommercialEvents({ subject_type: "cart_transfer", subject_id: transferId });
  const settledRow = await svc.retrieveCartTransfer(transfer.id);
  assert.ok(settledRow.settled_at);
  const [event, ...extra] = await eventsFor(transfer.id);
  assert.equal(extra.length, 0);
  assert.equal(event.name, "b2b.cart.transferred");
  assert.equal(event.dedupe_key, `b2b.cart.transferred:${transfer.id}`);
  assert.deepEqual(event.payload, {
    transfer_id: transfer.id,
    company_id: "xfer_company",
    proposition_id: proposition.id,
    source_cart_id: cart.id,
    initiator: { type: "customer", id: "xfer_customer" },
    intent: "quote",
    revision: 1,
  });
  await svc.finalizeCartTransfer({
    id: transfer.id,
    version: settledRow.operation_version,
    at: new Date(),
  });
  assert.equal((await eventsFor(transfer.id)).length, 1);
  // A later replay keeps the first result: same dates, same single outbox row.
  const iso = (value: unknown) => new Date(value as any).toISOString();
  const replayed = await svc.finalizeCartTransfer({
    id: transfer.id,
    version: settledRow.operation_version,
    at: new Date(Date.now() + 3_600_000),
  });
  const reread = await svc.retrieveCartTransfer(transfer.id);
  for (const row of [replayed, reread]) {
    assert.equal(iso(row.settled_at), iso(settledRow.settled_at));
    assert.equal(iso(row.hold_committed_at), iso(settledRow.hold_committed_at));
  }
  const replayEvents = await eventsFor(transfer.id);
  assert.deepEqual(replayEvents.map((e: any) => e.id), [event.id]);
  const dupEvent: any = await settle(
    db.raw(
      `insert into b2b_commercial_event(id,name,company_id,subject_type,subject_id,dedupe_key,payload)
       values ('xfer_dup_event','b2b.cart.transferred','xfer_company','cart_transfer',?,?,'{}')`,
      [transfer.id, event.dedupe_key],
    ),
  );
  assert.equal(dupEvent.error?.code, "23505");
  checks.outbox = {
    rows: 1,
    replay_rows: 1,
    later_replay_keeps_dates: true,
    unique_dedupe_key: dupEvent.error.code,
    payload_keys: Object.keys(event.payload).sort(),
  };

  // Worker passes see every unsettled row of this database, so the synthetic rows of (d),
  // which have no real Cart, are closed first; every worker error then fails the run.
  // Rows must be strictly older than `now - grace`.
  const RESUMABLE = ["started", "holding", "drafting", "drafted", "committed", "failed"];
  const pendingIds = async () =>
    (await svc.listCartTransfers({ settled_at: null, state: RESUMABLE })).map(
      (r: any) => r.id,
    );
  const stillPending = async (id: string) => (await pendingIds()).includes(id);
  const pause = () => new Promise((resolve) => setTimeout(resolve, 20));
  const runWorker = async (options: { limit?: number } = {}) => {
    await pause();
    const report = await recoverTransfers(ports, {
      limit: options.limit ?? 100,
      graceMs: 0,
    });
    assert.deepEqual(report.errors, []);
    return report;
  };
  await svc.settleFailedCartTransfer({
    id: failed.id,
    version: failed.operation_version,
    at: new Date(),
  });
  const reclaimedFailed = await svc.advanceCartTransfer({
    id: reclaimed.transfer.id,
    version: reclaimed.transfer.operation_version,
    from: ["started"],
    data: { state: "failed", error_code: "synthetic" },
  });
  await svc.settleFailedCartTransfer({
    id: reclaimedFailed.id,
    version: reclaimedFailed.operation_version,
    at: new Date(),
  });
  // Only the (e) loser may remain (failed, Cart owned by the winner): one clean pass.
  await runWorker();
  assert.deepEqual(await pendingIds(), []);

  // (h) Interruption after the Core commit and before the final write: the worker
  // finishes it with one outbox row; a second pass selects nothing.
  const lostCart = await fixture();
  const interrupted = {
    ...ports,
    store: {
      ...ports.store,
      async finalize() {
        throw new Error("synthetic crash after Core commit");
      },
    },
  };
  const lostKey = "final-key-aaaaaaaaaaa";
  const lostRun: any = await settle(
    startTransfer(interrupted, {
      company_id: "xfer_company",
      actor: { type: "customer", id: "xfer_customer" },
      cart_id: lostCart.id,
      intent: "quote",
      idempotency_key: lostKey,
      expected_fingerprint: cartFingerprint(await ports.cart.load(lostCart.id)),
    }),
  );
  assert.ok(lostRun.error);
  const [lost1] = await svc.listCartTransfers({ idempotency_key: lostKey });
  assert.equal(lost1.state, "committed");
  assert.equal(lost1.hold_committed_at, null);
  assert.equal(lost1.settled_at, null);
  assert.equal((await core.getPurchaseState(lostCart.id)).state, "transferred");
  assert.equal((await eventsFor(lost1.id)).length, 0);
  assert.equal(await stillPending(lost1.id), true);
  await runWorker();
  const lost2 = await svc.retrieveCartTransfer(lost1.id);
  assert.ok(lost2.hold_committed_at);
  assert.ok(lost2.settled_at);
  assert.equal((await eventsFor(lost1.id)).length, 1);
  assert.equal(await draftsFor(lost1.id), 1);
  assert.equal(await stillPending(lost1.id), false);
  await runWorker();
  assert.equal((await eventsFor(lost1.id)).length, 1);
  checks.worker_finalize = {
    before: "committed without marker",
    after: "settled",
    outbox_rows: 1,
    drafts: 1,
    second_pass_selected: false,
  };

  // (i) A failed row whose hold was never released: the worker releases and settles
  // it, and the next pass no longer selects it.
  const heldCart = await fixture();
  const stuck = {
    ...ports,
    holds: {
      ...ports.holds,
      async release() {
        throw new Error("synthetic crash before release");
      },
    },
    drafts: {
      ...ports.drafts,
      async validate() {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "Synthetic precondition lost",
          "synthetic_precondition",
        );
      },
    },
  };
  const heldKey = "failed-key-aaaaaaaaaa";
  const heldRun: any = await settle(
    startTransfer(stuck, {
      company_id: "xfer_company",
      actor: { type: "customer", id: "xfer_customer" },
      cart_id: heldCart.id,
      intent: "quote",
      idempotency_key: heldKey,
      expected_fingerprint: cartFingerprint(await ports.cart.load(heldCart.id)),
    }),
  );
  assert.ok(heldRun.error);
  const [held1] = await svc.listCartTransfers({ idempotency_key: heldKey });
  assert.equal(held1.state, "failed");
  assert.equal(held1.settled_at, null);
  assert.equal((await core.getPurchaseState(heldCart.id)).state, "held");
  await runWorker();
  const held2 = await svc.retrieveCartTransfer(held1.id);
  assert.ok(held2.settled_at);
  assert.equal((await core.getPurchaseState(heldCart.id)).state, "open");
  assert.equal(await draftsFor(held1.id), 0);
  assert.equal((await eventsFor(held1.id)).length, 0);
  assert.equal(await stillPending(held1.id), false);
  checks.worker_failed = {
    before: "failed, Cart held",
    after: "settled, Cart open",
    drafts: 0,
    outbox_rows: 0,
    second_pass_selected: false,
  };

  // (j) Fairness of the SQL selection: two rows whose leases stay held by live drivers
  // fill the first batch; they keep version, state and updated_at but move to the back
  // of the queue, so the next pass resumes the row behind them. No lease is forced.
  assert.deepEqual(await pendingIds(), []);
  const queued: any[] = [];
  for (const key of ["fair-key-aaaaaaaaaaa", "fair-key-bbbbbbbbbbb", "fair-key-ccccccccccc"]) {
    const fairCart = await fixture();
    const claimed = await svc.claimCartTransfer({
      ...claim(key),
      source_cart_id: fairCart.id,
    });
    await svc.advanceCartTransfer({
      id: claimed.transfer.id,
      version: claimed.transfer.operation_version,
      from: ["started"],
      data: { state: "failed", error_code: "synthetic" },
    });
    // Compare the worker against the persisted value after the ORM flush, not the
    // DTO assembled before its timestamp hook has completed.
    queued.push(await svc.retrieveCartTransfer(claimed.transfer.id));
    await pause();
  }
  const [busyA, busyB, behind] = queued;
  let ready!: () => void;
  let open!: () => void;
  const leased = new Promise<void>((resolve) => (ready = resolve));
  const gate = new Promise<void>((resolve) => (open = resolve));
  const holding = ports.withLease(busyA.id, () =>
    ports.withLease(busyB.id, async () => {
      ready();
      await gate;
    }),
  );
  await leased;
  let firstFair: any;
  let secondFair: any;
  try {
    firstFair = await runWorker({ limit: 2 });
    assert.equal(firstFair.scanned, 2);
    assert.equal(firstFair.busy, 2);
    assert.equal(await stillPending(behind.id), true);
    for (const row of [busyA, busyB]) {
      const now = await svc.retrieveCartTransfer(row.id);
      assert.equal(now.operation_version, row.operation_version);
      assert.equal(now.state, "failed");
      assert.equal(iso(now.updated_at), iso(row.updated_at));
      assert.ok(now.recovery_queued_at, "requeued behind the others");
      assert.equal(now.settled_at, null);
    }
    secondFair = await runWorker({ limit: 2 });
    assert.equal(secondFair.settled, 1);
    assert.equal(secondFair.busy, 1);
    assert.ok((await svc.retrieveCartTransfer(behind.id)).settled_at);
  } finally {
    open();
    await holding;
  }
  const thirdFair = await runWorker({ limit: 2 });
  assert.equal(thirdFair.settled, 2);
  assert.deepEqual(await pendingIds(), []);
  for (const row of [busyA, busyB])
    assert.equal(
      (await svc.retrieveCartTransfer(row.id)).operation_version,
      row.operation_version + 1,
      "only the pass that owned the lease took the row over",
    );
  checks.fairness = {
    first_pass: { scanned: firstFair.scanned, busy: firstFair.busy },
    second_pass: { settled: secondFair.settled, busy: secondFair.busy },
    busy_rows_unchanged: true,
    row_behind_resumed: true,
  };

  if (process.env.CART_TRANSFER_RECEIPT)
    writeFileSync(
      process.env.CART_TRANSFER_RECEIPT,
      JSON.stringify(
        {
          kind: "Cart -> draft transfer, native order module, PostgreSQL leases and configured locking provider; one Medusa process",
          source_sha: process.env.SOURCE_SHA ?? null,
          checks,
        },
        null,
        2,
      ),
    );
}
