import { MedusaError } from "@medusajs/framework/utils";
import {
  HOLDER_MODULE,
  assertSnapshotAddresses,
  blockerError,
  cartFingerprint,
  historySnapshot,
  deterministicDraftId,
  paymentBlocker,
  requestHash,
  transferBlockers,
  transferSnapshot,
  type TransferActor,
  type TransferIntent,
} from "./cart-transfer-policy";

/** Cart -> native draft transfer. Pure orchestration over ports so that the same code
 * runs against Medusa (cart-transfer.ts) and in-memory fakes (tests).
 *
 * started --hold--> holding --checks--> drafting --native--> drafted --commit--> committed
 *    |                 |                    |                   |                  |
 *  failed           failed            needs_recovery      needs_recovery    conflict_detected
 *
 * Invariants: one live claim per Cart; every write is a compare-and-set on
 * operation_version; the Cart hold is only released from `failed`, which is reached
 * before any native draft call; nothing reactivates a Cart once `drafting` began.
 * `settled_at` closes a row: committed with its final marker and outbox row, or failed
 * with its hold released. The recovery worker only selects unsettled resumable rows,
 * in a persistent rotating order (`recovery_queued_at`), so busy rows cannot starve others.
 * A failed row whose own hold is already committed is a conflict, never released. */

export type TransferRow = {
  id: string;
  company_id: string;
  source_cart_id: string;
  actor_type: "customer" | "user";
  actor_id: string;
  customer_id: string;
  intent: TransferIntent;
  idempotency_key: string;
  request_hash: string;
  cart_fingerprint: string;
  snapshot: Record<string, any>;
  message: string | null;
  justification: string | null;
  state: string;
  draft_order_id: string | null;
  proposition_id: string | null;
  error_code: string | null;
  operation_version: number;
  hold_committed_at: Date | string | null;
  /** Nothing left to do: final marker + outbox written, or a failed row's hold settled. */
  settled_at?: Date | string | null;
  /** Last recovery attempt; the worker queue position (falls back to updated_at). */
  recovery_queued_at?: Date | string | null;
  created_at?: Date | string;
  updated_at?: Date | string;
};

export type TransferPorts = {
  store: {
    findByKey(scope: {
      company_id: string;
      actor_type: string;
      actor_id: string;
      idempotency_key: string;
    }): Promise<TransferRow | null>;
    findLive(cartId: string): Promise<TransferRow | null>;
    retrieve(id: string): Promise<TransferRow>;
    claim(input: Record<string, any>): Promise<{
      transfer: TransferRow;
      created: boolean;
    }>;
    takeOver(id: string): Promise<TransferRow>;
    advance(input: {
      id: string;
      version: number;
      from: string[];
      data: Record<string, any>;
    }): Promise<TransferRow>;
    commit(input: {
      id: string;
      version: number;
      proposition: Record<string, any>;
      message?: {
        author_id: string;
        author_type: "merchant" | "customer";
        text: string;
      } | null;
    }): Promise<{ transfer: TransferRow; proposition: any }>;
    /** committed -> final: hold_committed_at, settled_at and one `b2b.cart.transferred`
     * outbox row in one transaction, idempotent on the transfer. */
    finalize(input: {
      id: string;
      version: number;
      at: Date;
    }): Promise<TransferRow>;
    /** failed -> settled once the hold is released or is not ours. */
    settleFailed(input: {
      id: string;
      version: number;
      at: Date;
    }): Promise<TransferRow>;
    /** Takes up to `limit` unsettled resumable rows touched before `before`, ordered by
     * their queue position (last recovery attempt, else last touch), and moves each one
     * to the back of the queue (`recovery_queued_at = at`) before it is driven. Only that
     * column is written: no version, state or updated_at change, no lease taken. A row
     * that stays busy therefore cannot hold back the rows behind it. */
    takePending(input: {
      limit: number;
      before: Date;
      at: Date;
    }): Promise<TransferRow[]>;
    /** An open legacy RFQ copy of this Cart. */
    legacyActive(companyId: string, cartId: string): Promise<boolean>;
  };
  /** `b2b-checkout:{cart}` then the native `cart_id` key, the Core checkout order. */
  withCartLocks<T>(cartId: string, job: () => Promise<T>): Promise<T>;
  /** Non-blocking recovery lease; one driver per transfer. */
  withLease<T>(
    id: string,
    job: () => Promise<T>,
  ): Promise<{ acquired: false } | { acquired: true; value: T }>;
  access: {
    /** Re-checks the actor right now (customer: active Buyer of an active Company). */
    assertActor(actor: TransferActor, companyId: string): Promise<void>;
    /** Server Cart of this Company; 404/403 for another Company. */
    loadCart(
      actor: TransferActor,
      companyId: string,
      cartId: string,
    ): Promise<any>;
    /** Existing native customer, active Company and active Buyer membership of the
     * addressee. */
    assertParties(t: {
      company_id: string;
      customer_id: string;
    }): Promise<void>;
    addresses(companyId: string): Promise<any[]>;
  };
  cart: {
    load(cartId: string): Promise<any>;
    hasOrder(cart: any): Promise<boolean>;
    purchaseState(cartId: string): Promise<{
      state: "open" | "held" | "transferred";
      holder_module: string | null;
      holder_ref: string | null;
    }>;
  };
  holds: {
    hold(t: TransferRow): Promise<void>;
    commit(t: TransferRow): Promise<void>;
    release(t: TransferRow): Promise<void>;
  };
  drafts: {
    /** Commercial checks of the snapshot (Company, region, addresses, variants,
     * shipping profile) with no native write, so a refusal can still free the Cart. */
    validate(t: TransferRow): Promise<void>;
    /** By ID or transfer marker, soft-deleted rows included. */
    find(
      draftId: string,
      transferId: string,
    ): Promise<{ id: string; deleted: boolean } | null>;
    create(t: TransferRow, draftId: string): Promise<{ id: string }>;
    snapshot(draftId: string): Promise<any>;
  };
  now(): Date;
};

export type StartTransferInput = {
  company_id: string;
  actor: TransferActor;
  cart_id: string;
  intent: TransferIntent;
  idempotency_key: string;
  expected_fingerprint: string;
  /** Merchant only: the Buyer who receives the draft. Defaults to the Cart owner. */
  customer_id?: string | null;
  message?: string | null;
  justification?: string | null;
};

/** Result of the locked placement: a replay of an existing claim, or a new claim. */
type Placement =
  { kind: "replay"; transfer: TransferRow } | { kind: "started"; id: string };

export type TransferOutcome = {
  transfer: TransferRow;
  created: boolean;
  /** Another driver holds the lease; the row is the last persisted state. */
  busy: boolean;
};

const BUSINESS_ERRORS = new Set<string>([
  MedusaError.Types.NOT_FOUND,
  MedusaError.Types.NOT_ALLOWED,
  MedusaError.Types.INVALID_DATA,
  MedusaError.Types.INVALID_ARGUMENT,
  MedusaError.Types.UNAUTHORIZED,
  MedusaError.Types.FORBIDDEN,
  MedusaError.Types.CONFLICT,
]);
/** A decided refusal (access, state, input), as opposed to an infrastructure failure
 * that may succeed on retry. */
export const isBusinessError = (error: any) =>
  !!error && BUSINESS_ERRORS.has(error.type);
const errorCode = (error: any, fallback: string) =>
  (typeof error?.code === "string" && error.code) ||
  (typeof error?.type === "string" && error.type) ||
  fallback;
export const isFenced = (error: any) =>
  error?.code === "transfer_fenced" || error?.code === "transfer_state_changed";

const ours = (
  state: {
    state: string;
    holder_module: string | null;
    holder_ref: string | null;
  },
  t: { id: string },
) => state.holder_module === HOLDER_MODULE && state.holder_ref === t.id;

export async function startTransfer(
  ports: TransferPorts,
  input: StartTransferInput,
): Promise<TransferOutcome> {
  const hash = requestHash({
    company_id: input.company_id,
    actor: input.actor,
    cart_id: input.cart_id,
    intent: input.intent,
    expected_fingerprint: input.expected_fingerprint,
    customer_id: input.customer_id,
    message: input.message,
    justification: input.justification,
  });
  // A Buyer always addresses the draft to themself; only a merchant may name a colleague.
  if (
    input.actor.type === "customer" &&
    input.customer_id &&
    input.customer_id !== input.actor.id
  )
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "A Buyer can only address a transfer to themself",
      "transfer_addressee_not_allowed",
    );
  const key = {
    company_id: input.company_id,
    actor_type: input.actor.type,
    actor_id: input.actor.id,
    idempotency_key: input.idempotency_key,
  };
  const prior = await ports.store.findByKey(key);
  if (prior) return replay(ports, prior, hash, input.actor);

  const placed = await ports.withCartLocks(
    input.cart_id,
    async (): Promise<Placement> => {
      // A double-click waits on the Cart locks, then lands here as a replay.
      const again = await ports.store.findByKey(key);
      if (again) return { kind: "replay", transfer: again };
      const cart = await ports.access.loadCart(
        input.actor,
        input.company_id,
        input.cart_id,
      );
      // The addressee is distinct from the actor and from the Cart creator, who stays
      // recorded on the source Cart. A revoked creator is never reactivated.
      const customerId =
        input.actor.type === "customer"
          ? input.actor.id
          : (input.customer_id ?? cart.customer_id);
      if (!customerId)
        blockerError("cart_owner_missing", "This cart has no Buyer to address");
      await ports.access.assertParties({
        company_id: input.company_id,
        customer_id: customerId,
      });
      const [hasOrder, purchaseState, legacyActive, live, addresses] =
        await Promise.all([
          ports.cart.hasOrder(cart),
          ports.cart.purchaseState(cart.id),
          ports.store.legacyActive(input.company_id, cart.id),
          ports.store.findLive(cart.id),
          ports.access.addresses(input.company_id),
        ]);
      const [blocker] = transferBlockers({
        cart,
        hasOrder,
        purchaseState,
        legacyActive,
        liveTransfer: !!live,
        addresses,
      });
      if (blocker) blockerError(blocker);
      if (cartFingerprint(cart) !== input.expected_fingerprint)
        blockerError("cart_fingerprint_mismatch");
      const snapshot = transferSnapshot(cart, addresses, {
        addressee_customer_id: customerId,
      });
      const { transfer, created } = await ports.store.claim({
        company_id: input.company_id,
        source_cart_id: cart.id,
        actor_type: input.actor.type,
        actor_id: input.actor.id,
        customer_id: customerId,
        intent: input.intent,
        idempotency_key: input.idempotency_key,
        request_hash: hash,
        cart_fingerprint: input.expected_fingerprint,
        snapshot,
        message: input.message ?? null,
        justification: input.justification ?? null,
      });
      if (!created) return { kind: "replay", transfer };
      try {
        await ports.holds.hold(transfer);
      } catch (error) {
        // Nothing native exists yet: the claim fails and frees the Cart for a new attempt.
        await ports.store
          .advance({
            id: transfer.id,
            version: transfer.operation_version,
            from: ["started"],
            data: {
              state: "failed",
              error_code: errorCode(error, "hold_failed"),
            },
          })
          .catch(() => undefined);
        throw error;
      }
      try {
        await ports.store.advance({
          id: transfer.id,
          version: transfer.operation_version,
          from: ["started"],
          data: { state: "holding" },
        });
      } catch (error) {
        // A recovery driver took over; it will see our hold and continue.
        if (!isFenced(error)) throw error;
      }
      return { kind: "started", id: transfer.id };
    },
  );
  if (placed.kind === "replay")
    return replay(ports, placed.transfer, hash, input.actor);
  const driven = await driveTransfer(ports, placed.id);
  return { ...driven, created: true };
}

async function replay(
  ports: TransferPorts,
  transfer: TransferRow,
  hash: string,
  actor: TransferActor,
): Promise<TransferOutcome> {
  if (transfer.request_hash !== hash)
    throw new MedusaError(
      MedusaError.Types.DUPLICATE_ERROR,
      "This Idempotency-Key was already used for another request",
      "idempotency_key_reused",
    );
  // A replay is a new request: a revoked Buyer gets no result and drives nothing.
  await ports.access.assertActor(actor, transfer.company_id);
  return { ...(await driveTransfer(ports, transfer.id)), created: false };
}

/** Nothing a driver may do: waiting for a merchant, or finished. */
export function transferSettled(t: TransferRow) {
  return (
    t.state === "needs_recovery" ||
    t.state === "conflict_detected" ||
    (t.state === "committed" && !!t.hold_committed_at && !!t.settled_at) ||
    (t.state === "failed" && !!t.settled_at)
  );
}

/** Resumes a transfer from its persisted state. Callers authorise the actor first. */
export async function driveTransfer(
  ports: TransferPorts,
  id: string,
): Promise<Omit<TransferOutcome, "created">> {
  const current = await ports.store.retrieve(id);
  if (transferSettled(current)) return { transfer: current, busy: false };
  let lease: { acquired: false } | { acquired: true; value: TransferRow };
  try {
    lease = await ports.withLease(id, async () => {
      let t = await ports.store.takeOver(id);
      // Each step persists one transition; the state machine has at most 6 of them.
      for (let i = 0; i < 8; i++) {
        const next = await step(ports, t);
        if (!next) break;
        t = next;
      }
      return t;
    });
  } catch (error) {
    // Another driver took over mid-flight: report its state, never write after it.
    if (!isFenced(error)) throw error;
    return { transfer: await ports.store.retrieve(id), busy: true };
  }
  if (!lease.acquired)
    return { transfer: await ports.store.retrieve(id), busy: true };
  return { transfer: lease.value, busy: false };
}

export type RecoveryReport = {
  scanned: number;
  /** Finished in this run (committed + final marker, or failed and released). */
  settled: number;
  /** Lease held by another driver; retried on a later run. */
  busy: number;
  /** Stopped at needs_recovery or conflict_detected: a merchant must act. */
  attention: number;
  /** Still in progress (e.g. retryable native failure recorded). */
  pending: number;
  errors: { id: string; code: string }[];
};

/** One bounded recovery pass, run by the scheduled job. Each row goes through
 * driveTransfer, so locks, lease and fencing are the same as for an HTTP drive. Rows
 * touched within `graceMs` are left to their in-flight request. Nothing is sent. */
export async function recoverTransfers(
  ports: TransferPorts,
  options: { limit?: number; graceMs?: number } = {},
): Promise<RecoveryReport> {
  const limit = Math.max(1, Math.min(options.limit ?? 25, 100));
  const now = ports.now();
  const before = new Date(now.getTime() - (options.graceMs ?? 30_000));
  // Busy rows are requeued too, so a first batch that stays busy never starves the rest.
  const rows = await ports.store.takePending({ limit, before, at: now });
  const report: RecoveryReport = {
    scanned: rows.length,
    settled: 0,
    busy: 0,
    attention: 0,
    pending: 0,
    errors: [],
  };
  for (const row of rows) {
    try {
      const { transfer, busy } = await driveTransfer(ports, row.id);
      if (busy) report.busy++;
      else if (
        transfer.state === "needs_recovery" ||
        transfer.state === "conflict_detected"
      )
        report.attention++;
      else if (transferSettled(transfer)) report.settled++;
      else report.pending++;
    } catch (error) {
      // One row never stops the pass; it stays unsettled and is retried later.
      report.errors.push({
        id: row.id,
        code: errorCode(error, "recovery_failed"),
      });
    }
  }
  return report;
}

/** One transition; null when the row is terminal for this driver. */
async function step(
  ports: TransferPorts,
  t: TransferRow,
): Promise<TransferRow | null> {
  const advance = (from: string[], data: Record<string, any>) =>
    ports.store.advance({ id: t.id, version: t.operation_version, from, data });
  switch (t.state) {
    case "started":
      return ports.withCartLocks(t.source_cart_id, async () => {
        const state = await ports.cart.purchaseState(t.source_cart_id);
        if (state.state === "held" && ours(state, t))
          return advance(["started"], { state: "holding" });
        return advance(["started"], {
          state: "failed",
          error_code: t.error_code ?? "hold_not_placed",
        });
      });

    case "holding":
      return ports.withCartLocks(t.source_cart_id, async () => {
        const state = await ports.cart.purchaseState(t.source_cart_id);
        if (!(state.state === "held" && ours(state, t)))
          return advance(["holding"], {
            state: ours(state, t) ? "needs_recovery" : "failed",
            error_code: "hold_lost",
          });
        try {
          await ports.access.assertParties(t);
          const cart = await ports.cart.load(t.source_cart_id);
          if (await ports.cart.hasOrder(cart)) blockerError("cart_completed");
          const payment = paymentBlocker(cart);
          if (payment) blockerError(payment);
          // A Company address edited since the claim would change delivery details.
          assertSnapshotAddresses(
            t.snapshot,
            await ports.access.addresses(t.company_id),
          );
          await ports.drafts.validate(t);
        } catch (error) {
          if (!isBusinessError(error)) throw error;
          // Failed is persisted first; the release is replayed by the `failed` step.
          const failed = await advance(["holding"], {
            state: "failed",
            error_code: errorCode(error, "preconditions_lost"),
          });
          await ports.holds.release(failed);
          return failed;
        }
        // Intention before effect: the expected native ID is durable before the call.
        return advance(["holding"], {
          state: "drafting",
          draft_order_id: deterministicDraftId(t.id),
          error_code: null,
        });
      });

    case "drafting": {
      const draftId = t.draft_order_id ?? deterministicDraftId(t.id);
      const existing = await ports.drafts.find(draftId, t.id);
      if (existing)
        // A crash left a draft whose follow-up steps (lines, shipping, promotions,
        // taxes) cannot be proven complete: fail closed, keep the Cart held.
        return advance(["drafting"], {
          state: "needs_recovery",
          draft_order_id: existing.id,
          error_code: existing.deleted
            ? "draft_deleted"
            : "draft_effects_unverified",
        });
      let created: { id: string };
      try {
        created = await ports.drafts.create(t, draftId);
      } catch (error) {
        const after = await ports.drafts.find(draftId, t.id);
        if (after)
          return advance(["drafting"], {
            state: "needs_recovery",
            draft_order_id: after.id,
            error_code: "draft_creation_failed",
          });
        if (isBusinessError(error))
          return advance(["drafting"], {
            state: "needs_recovery",
            error_code: "draft_input_rejected",
          });
        await advance(["drafting"], {
          error_code: "draft_creation_retryable",
        });
        throw error;
      }
      if (created.id !== draftId)
        return advance(["drafting"], {
          state: "needs_recovery",
          draft_order_id: created.id,
          error_code: "native_id_not_honoured",
        });
      return advance(["drafting"], { state: "drafted", error_code: null });
    }

    case "drafted": {
      try {
        await ports.access.assertParties(t);
        const cart = await ports.cart.load(t.source_cart_id);
        if (await ports.cart.hasOrder(cart)) blockerError("cart_completed");
        const state = await ports.cart.purchaseState(t.source_cart_id);
        if (!(state.state === "held" && ours(state, t)))
          blockerError("hold_lost");
      } catch (error) {
        if (!isBusinessError(error)) throw error;
        return advance(["drafted"], {
          state: "needs_recovery",
          error_code: errorCode(error, "preconditions_lost"),
        });
      }
      const customer = t.actor_type === "customer";
      const draftId = t.draft_order_id as string;
      const at = ports.now().toISOString();
      const { transfer } = await ports.store.commit({
        id: t.id,
        version: t.operation_version,
        proposition: {
          company_id: t.company_id,
          customer_id: t.customer_id,
          draft_order_id: draftId,
          status: customer ? "requested" : "draft",
          origin: customer ? "customer" : "merchant",
          entry_mode: "transfer",
          intent: t.intent,
          source_cart_id: t.source_cart_id,
          revision: 1,
          published_snapshot: customer
            ? await ports.drafts.snapshot(draftId)
            : null,
          history: [
            {
              action: "transferred",
              snapshot: historySnapshot(t.snapshot.original_cart ?? t.snapshot),
              revision: 1,
              actor_id: t.actor_id,
              actor_type: t.actor_type,
              customer_id: t.customer_id,
              source_cart_customer_id: t.snapshot.cart_customer_id ?? undefined,
              intent: t.intent,
              justification: t.justification ?? undefined,
              message: t.message ?? undefined,
              created_at: at,
            },
          ],
        },
        message: t.message
          ? {
              author_id: t.actor_id,
              author_type: customer ? "customer" : "merchant",
              text: t.message,
            }
          : null,
      });
      return transfer;
    }

    case "committed":
      if (t.settled_at) return null;
      // Core commit already recorded: only the final marker and the outbox row are missing.
      if (t.hold_committed_at)
        return ports.store.finalize({
          id: t.id,
          version: t.operation_version,
          at: ports.now(),
        });
      return ports.withCartLocks(t.source_cart_id, async () => {
        const cart = await ports.cart.load(t.source_cart_id);
        if (await ports.cart.hasOrder(cart))
          return advance(["committed"], {
            state: "conflict_detected",
            error_code: "cart_completed",
          });
        try {
          await ports.holds.commit(t);
        } catch (error) {
          if (!isBusinessError(error)) throw error;
          return advance(["committed"], {
            state: "conflict_detected",
            error_code: errorCode(error, "hold_commit_refused"),
          });
        }
        // The Core commit is idempotent; if this write is lost, a replay commits again
        // (no-op) and finalizes once.
        return ports.store.finalize({
          id: t.id,
          version: t.operation_version,
          at: ports.now(),
        });
      });

    case "failed":
      if (t.settled_at) return null;
      // Failed is reached before any native call: only here may an uncommitted hold be
      // released. A hold that is absent or owned by someone else is left untouched.
      return ports.withCartLocks(t.source_cart_id, async () => {
        const state = await ports.cart.purchaseState(t.source_cart_id);
        // Our hold already committed contradicts `failed`: the Cart stays transferred,
        // nothing is released, a merchant decides.
        if (state.state === "transferred" && ours(state, t))
          return advance(["failed"], {
            state: "conflict_detected",
            error_code: "failed_hold_committed",
          });
        if (state.state === "held" && ours(state, t))
          await ports.holds.release(t);
        return ports.store.settleFailed({
          id: t.id,
          version: t.operation_version,
          at: ports.now(),
        });
      });

    default:
      return null;
  }
}
