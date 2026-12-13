import type { Context } from "@medusajs/framework/types";
import type { PublishedOfferDocumentProfiles } from "../../negotiation/lib/document-integration";
import {
  MedusaService,
  InjectTransactionManager,
  InjectManager,
  EmitEvents,
  MedusaContext,
  MedusaError,
} from "@medusajs/framework/utils";
import {
  Proposition,
  PropositionAcceptance,
  PropositionPlacementAttempt,
  QuoteSettings,
  QuoteMessage,
  CartTransfer,
  CommercialEvent,
  FollowupEntry,
  InternalNote,
} from "./models/index";
import {
  COMMERCIAL_EVENT_NAMES,
  cartTransferredEvent,
  propositionPublishedEvent,
  noteAddedEvent,
  type CommercialEventInput,
} from "./commercial-events";
import {
  followupOf,
  planCommercialFact,
  planFollowupChange,
  planInitialFollowup,
  type FollowupActorRef,
  type FollowupPlan,
} from "../../negotiation/lib/followup";
import { lifecyclePatch } from "../../negotiation/lib/lifecycle";
import type { CommercialFact } from "../../negotiation/lib/followup-policy";
import {
  assertCommercialWrite,
  confirmedReplay,
  discardable,
  type CommercialExpectation,
} from "../../negotiation/lib/commercial-write";

export type ClaimCartTransferInput = {
  company_id: string;
  source_cart_id: string;
  actor_type: "customer" | "user";
  actor_id: string;
  customer_id: string;
  intent: "quote" | "assistance" | "prepared_order";
  idempotency_key: string;
  request_hash: string;
  cart_fingerprint: string;
  snapshot: Record<string, unknown>;
  message?: string | null;
  justification?: string | null;
};

export type AdvanceCartTransferInput = {
  id: string;
  version: number;
  from: string[];
  data: Record<string, unknown>;
};

export type CommitCartTransferInput = {
  id: string;
  version: number;
  proposition: Record<string, unknown>;
  message?: {
    author_id: string;
    author_type: "merchant" | "customer";
    text: string;
  } | null;
};

export type SettleCartTransferInput = {
  id: string;
  version: number;
  at: Date;
};

type FollowupMessageInput = {
  author_id: string;
  author_type: "merchant" | "customer";
  text: string;
};

export type CreatePropositionWithFollowupInput = {
  proposition: Record<string, unknown>;
  actor: FollowupActorRef;
  message?: FollowupMessageInput | null;
};

export type CommercialFactInput = {
  id: string;
  company_id: string;
  // Commercial columns written with the follow-up, in the same transaction.
  update?: Record<string, unknown>;
  // Revision (and status) the caller checked. Required with commercial columns or a message.
  expect?: CommercialExpectation;
  // null: merchant message, journaled without changing the expected actor.
  fact: CommercialFact | null;
  actor: FollowupActorRef;
  message?: FollowupMessageInput | null;
  payment_due?: boolean;
  now?: Date;
};

/** Rows this call created. event_ids leaves out an outbox row that already existed. */
export type CommercialFactResult = {
  proposition: any;
  message_id: string | null;
  entry_ids: string[];
  event_ids: string[];
  replayed?: boolean;
};

/** States a recovery worker may resume. needs_recovery and conflict_detected wait for a human. */
const RESUMABLE_STATES = [
  "started",
  "holding",
  "drafting",
  "drafted",
  "committed",
  "failed",
];

const LIVE_STATES = [
  "started",
  "holding",
  "drafting",
  "drafted",
  "committed",
  "needs_recovery",
  "conflict_detected",
];

function transferConflict(code: string, message: string): never {
  throw new MedusaError(MedusaError.Types.CONFLICT, message, code);
}

export default class PropositionManagementService extends MedusaService({
  Proposition,
  PropositionAcceptance,
  PropositionPlacementAttempt,
  QuoteSettings,
  QuoteMessage,
  CartTransfer,
  CommercialEvent,
  FollowupEntry,
  InternalNote,
}) {
  /** One immutable Company agreement per revision; evidence and outbox share a transaction. */
  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async recordPropositionAcceptance(input: {
    proposition_id: string; company_id: string; draft_order_id: string; revision: number;
    accepted_by_customer_id: string; accepted_by_buyer_id: string; snapshot: Record<string, unknown>;
    commercial_signature: string; financial_snapshot: Record<string, unknown>; snapshot_hash: string;
  }, @MedusaContext() context: Context = {}): Promise<any> {
    const p = await this.lockedProposition_(input.proposition_id, input.company_id, context);
    if (p.status !== "published" || p.revision !== input.revision || p.draft_order_id !== input.draft_order_id || (p.expires_at && new Date(p.expires_at).getTime() <= Date.now()))
      transferConflict("acceptance_revision_conflict", "The published offer changed or expired before acceptance");
    const storage = this.__container__.b2bPropositionAcceptanceService;
    const [existing] = await storage.list({ proposition_id: p.id, revision: p.revision }, { take: 1 }, context);
    if (existing) {
      if (existing.company_id !== input.company_id || existing.accepted_by_customer_id !== input.accepted_by_customer_id || existing.snapshot_hash !== input.snapshot_hash || existing.commercial_signature !== input.commercial_signature)
        transferConflict("acceptance_conflict", "This offer revision was already accepted with another actor or snapshot");
      return this.baseRepository_.serialize(existing);
    }
    const [accepted] = await storage.create([{ ...input, accepted_at: new Date(), idempotency_key: `proposition-accept:${p.id}:${p.revision}` }], context);
    await this.__container__.b2bPropositionService.update([{ selector: { id: p.id }, data: { history: [...(p.history ?? []), { action: "accepted", actor_id: input.accepted_by_customer_id, revision: p.revision, acceptance_id: accepted.id, created_at: accepted.accepted_at }], follow_up_state: "closed", follow_up_action: null, follow_up_due_at: null, follow_up_version: (p.follow_up_version ?? 1) + 1 } }], context);
    await this.__container__.b2bPropositionFollowupEntryService.create([{ proposition_id: p.id, company_id: p.company_id, kind: "fact", fact: "accepted", actor_type: "customer", actor_id: input.accepted_by_customer_id, revision: p.revision, version: (p.follow_up_version ?? 1) + 1, from_state: null, to_state: null }], context);
    await this.recordCommercialEvent_({ name: "b2b.proposition.accepted", company_id: p.company_id, subject_type: "proposition", subject_id: p.id, dedupe_key: `proposition-accept:${p.id}:${p.revision}`, payload: { proposition_id: p.id, revision: p.revision, acceptance_id: accepted.id, customer_id: input.accepted_by_customer_id } }, context);
    return this.baseRepository_.serialize(accepted);
  }

  /** Fenced coordination writes; immutable actor/resource/snapshot fields never change. */
  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async advancePropositionPlacementAttempt(input: { id: string; version: number; from: string[]; data: Record<string, unknown> }, @MedusaContext() context: Context = {}): Promise<any> {
    await this.advisoryLock_(`b2b-draft-placement-attempt:${input.id}`, context);
    const allowed = new Set(["state", "receipts", "payment_sessions", "confirmation_input", "native_conversion", "order_id"]);
    if (Object.keys(input.data).some(key => !allowed.has(key))) transferConflict("draft_attempt_immutable", "Draft placement identity and snapshot are immutable");
    const storage = this.__container__.b2bPropositionPlacementAttemptService;
    const [current] = await storage.list({ id: input.id }, { take: 1 }, context);
    if (!current || current.version !== input.version || !input.from.includes(current.state)) transferConflict("draft_placement_fence_lost", "Draft placement changed; retain the initial authorization");
    const [updated] = await storage.update([{ selector: { id: current.id, version: input.version }, data: { ...input.data, version: input.version + 1 } }], context);
    if (!updated) transferConflict("draft_placement_fence_lost", "Draft placement ownership changed");
    return this.baseRepository_.serialize(updated);
  }

  private propositionLeaseManager?: { close?: () => Promise<void> };
  getPropositionLeaseManager() { return this.propositionLeaseManager; }
  setPropositionLeaseManager(manager: { close?: () => Promise<void> }) {
    if (this.propositionLeaseManager && this.propositionLeaseManager !== manager) throw new MedusaError(MedusaError.Types.CONFLICT, "The negotiation financial lease manager is already installed");
    this.propositionLeaseManager = manager;
  }
  readonly __hooks = { onApplicationShutdown: async () => { await this.propositionLeaseManager?.close?.(); } };

  /** Registered once by each installed business facade; no duplicated tables. */
  readonly negotiationFeatures = new Set<string>();
  readonly documentProfiles: PublishedOfferDocumentProfiles;
  private salesFactsAdapter?: {
    created(proposition: any, actor: any, context: Context): Promise<void>;
    applied(proposition: any, input: any, context: Context): Promise<void>;
    event(event: CommercialEventInput, context: Context): Promise<void>;
  };
  registerSalesFactsAdapter(
    adapter: NonNullable<typeof this.salesFactsAdapter>,
  ): Promise<void> {
    if (this.salesFactsAdapter)
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Sales facts adapter already registered",
      );
    this.salesFactsAdapter = adapter;
    return Promise.resolve();
  }

  constructor(
    dependencies: Record<string, unknown>,
    options: { document_profiles?: PublishedOfferDocumentProfiles } = {},
  ) {
    super(...arguments);
    const profiles = options.document_profiles ?? {};
    for (const [key, profile] of Object.entries(profiles)) {
      if (
        !/^(pdf|xlsx):(en|fr)$/.test(key) ||
        !profile ||
        typeof profile.provider_id !== "string" ||
        !profile.provider_id ||
        !Number.isSafeInteger(profile.version) ||
        profile.version < 1 ||
        (profile.templateRef !== undefined &&
          typeof profile.templateRef !== "string") ||
        (profile.buildInput !== undefined &&
          typeof profile.buildInput !== "function")
      ) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "Invalid application offer document profile",
        );
      }
    }
    this.documentProfiles = Object.freeze(
      Object.fromEntries(
        Object.entries(profiles).map(([key, value]) => [
          key,
          Object.freeze({ ...value }),
        ]),
      ),
    );
  }

  // MedusaService exposes these at runtime; its factory type omits protected members.
  declare protected __container__: Record<string, any>;
  declare protected baseRepository_: {
    serialize: (value: any) => Promise<any>;
  };

  /** Persists the claim of one Cart transfer. The idempotency scope is Company + actor +
   * key; the same key with another request hash is refused. One live claim per Cart
   * (also enforced by the partial unique index). No side effect outside this table. */
  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async claimCartTransfer(
    data: ClaimCartTransferInput,
    @MedusaContext() context: Context = {},
  ): Promise<{ transfer: any; created: boolean }> {
    // Lock order: idempotency scope, then Cart. No other method takes both.
    await this.advisoryLock_(
      `b2b-cart-transfer-key:${data.company_id}:${data.actor_type}:${data.actor_id}:${data.idempotency_key}`,
      context,
    );
    await this.advisoryLock_(
      `b2b-cart-transfer-cart:${data.source_cart_id}`,
      context,
    );
    const service = this.__container__.b2bCartTransferService;
    const [replay] = await service.list(
      {
        company_id: data.company_id,
        actor_type: data.actor_type,
        actor_id: data.actor_id,
        idempotency_key: data.idempotency_key,
      },
      { take: 1 },
      context,
    );
    if (replay) {
      if (replay.request_hash !== data.request_hash)
        throw new MedusaError(
          MedusaError.Types.DUPLICATE_ERROR,
          "This Idempotency-Key was already used for another request",
          "idempotency_key_reused",
        );
      return {
        transfer: await this.baseRepository_.serialize(replay),
        created: false,
      };
    }
    const [live] = await service.list(
      { source_cart_id: data.source_cart_id, state: LIVE_STATES },
      { take: 1 },
      context,
    );
    if (live)
      transferConflict(
        "cart_transfer_active",
        "This cart already has a transfer in progress or completed",
      );
    const [created] = await service.create(
      [
        {
          ...data,
          message: data.message ?? null,
          justification: data.justification ?? null,
          state: "started",
          operation_version: 0,
        },
      ],
      context,
    );
    return {
      transfer: await this.baseRepository_.serialize(created),
      created: true,
    };
  }

  /** Fencing: the caller holding the recovery lease bumps the version; every later
   * write of an older holder fails its compare-and-set. */
  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async takeOverCartTransfer(
    id: string,
    @MedusaContext() context: Context = {},
  ): Promise<any> {
    const row = await this.lockedTransfer_(id, context);
    const [taken] = await this.__container__.b2bCartTransferService.update(
      [
        {
          selector: { id: row.id },
          data: { operation_version: row.operation_version + 1 },
        },
      ],
      context,
    );
    return await this.baseRepository_.serialize(taken);
  }

  /** Compare-and-set on (version, state). A mismatch means another worker took over. */
  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async advanceCartTransfer(
    input: AdvanceCartTransferInput,
    @MedusaContext() context: Context = {},
  ): Promise<any> {
    const row = await this.lockedTransfer_(input.id, context);
    this.assertFence_(row, input.version, input.from);
    const [updated] = await this.__container__.b2bCartTransferService.update(
      [{ selector: { id: row.id }, data: input.data }],
      context,
    );
    return await this.baseRepository_.serialize(updated);
  }

  /** drafted -> committed in one transaction with the Proposition and its first
   * message. A replay after a lost response finds the committed row unchanged. */
  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async commitCartTransfer(
    input: CommitCartTransferInput,
    @MedusaContext() context: Context = {},
  ): Promise<{ transfer: any; proposition: any }> {
    const row = await this.lockedTransfer_(input.id, context);
    this.assertFence_(row, input.version, ["drafted"]);
    const propositions = this.__container__.b2bPropositionService;
    const [existing] = await propositions.list(
      { transfer_id: row.id },
      { take: 1 },
      context,
    );
    if (existing)
      transferConflict(
        "transfer_proposition_exists",
        "A proposition already exists for this transfer",
      );
    const [proposition] = await propositions.create(
      [{ ...this.initialLifecycle_(input.proposition), transfer_id: row.id }],
      context,
    );
    if (input.message?.text)
      await this.__container__.b2bQuoteMessageService.create(
        [{ ...input.message, quote_id: proposition.id, revision: 1 }],
        context,
      );
    const [transfer] = await this.__container__.b2bCartTransferService.update(
      [
        {
          selector: { id: row.id },
          data: {
            state: "committed",
            proposition_id: proposition.id,
            error_code: null,
          },
        },
      ],
      context,
    );
    return {
      transfer: await this.baseRepository_.serialize(transfer),
      proposition: await this.baseRepository_.serialize(proposition),
    };
  }

  /** Called after the Core hold commit. In one transaction: the final marker, the settled
   * marker and exactly one `b2b.cart.transferred` outbox row (unique dedupe key). If this
   * write is lost, the transfer stays `committed` without marker and the worker replays it.
   * Once settled, a replay changes nothing, whatever its `at`. */
  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async finalizeCartTransfer(
    input: SettleCartTransferInput,
    @MedusaContext() context: Context = {},
  ): Promise<any> {
    const row = await this.lockedTransfer_(input.id, context);
    this.assertFence_(row, input.version, ["committed"]);
    // A replay returns the first result: same dates, same single outbox row.
    if (row.settled_at) return await this.baseRepository_.serialize(row);
    if (!row.proposition_id)
      transferConflict(
        "transfer_proposition_missing",
        "A committed transfer has no proposition",
      );
    await this.recordCommercialEvent_(cartTransferredEvent(row), context);
    // The follow-up starts here, never before: an unfinished transfer has no business action.
    const proposition = await this.lockedProposition_(
      row.proposition_id,
      row.company_id,
      context,
    );
    const init = planInitialFollowup(
      proposition,
      { type: row.actor_type, id: row.actor_id },
      { now: input.at },
    );
    if (init) {
      if (proposition.status === "published")
        init.events.push(propositionPublishedEvent(proposition));
      await this.applyFollowupPlan_(proposition.id, init, {}, context);
    }
    const [updated] = await this.__container__.b2bCartTransferService.update(
      [
        {
          selector: { id: row.id },
          data: {
            hold_committed_at: row.hold_committed_at ?? input.at,
            settled_at: input.at,
          },
        },
      ],
      context,
    );
    return await this.baseRepository_.serialize(updated);
  }

  /** A failed transfer whose hold is released (or was never ours) has nothing left to do. */
  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async settleFailedCartTransfer(
    input: SettleCartTransferInput,
    @MedusaContext() context: Context = {},
  ): Promise<any> {
    const row = await this.lockedTransfer_(input.id, context);
    this.assertFence_(row, input.version, ["failed"]);
    if (row.settled_at) return await this.baseRepository_.serialize(row);
    const [updated] = await this.__container__.b2bCartTransferService.update(
      [{ selector: { id: row.id }, data: { settled_at: input.at } }],
      context,
    );
    return await this.baseRepository_.serialize(updated);
  }

  /** Worker selection with a persistent queue position. Takes up to `limit` unsettled
   * resumable rows untouched since `before` (grace), ordered by last recovery attempt or
   * else last touch, and stamps `recovery_queued_at` on them in the same statement. A row
   * whose lease stays busy keeps its version, state and updated_at, but goes to the back
   * of the queue, so it cannot starve the rows behind it. Concurrent workers get disjoint
   * batches (skip locked). No lease is taken or forced here. */
  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async takePendingCartTransfers(
    input: { limit: number; before: Date; at: Date },
    @MedusaContext() context: Context = {},
  ): Promise<any[]> {
    const states = RESUMABLE_STATES.map(() => "?").join(", ");
    const picked: { id: string; queued: Date | string }[] = await (
      context.transactionManager as any
    ).execute(
      `with "picked" as (
         select "id", coalesce("recovery_queued_at", "updated_at") as "queued"
           from "b2b_cart_transfer"
          where "settled_at" is null and "deleted_at" is null
            and "state" in (${states}) and "updated_at" < ?
          order by "queued" asc, "id" asc
          limit ? for update skip locked)
       update "b2b_cart_transfer" as "t" set "recovery_queued_at" = ?
         from "picked" where "t"."id" = "picked"."id"
       returning "t"."id", "picked"."queued"`,
      [...RESUMABLE_STATES, input.before, input.limit, input.at],
    );
    if (!picked.length) return [];
    // RETURNING has no order: drive the batch in its queue order before the stamp.
    picked.sort(
      (a, b) =>
        new Date(a.queued).getTime() - new Date(b.queued).getTime() ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
    const rows = await this.__container__.b2bCartTransferService.list(
      { id: picked.map((p) => p.id) },
      {},
      context,
    );
    const order = new Map(picked.map((p, i) => [p.id, i]));
    const serialized = await this.baseRepository_.serialize(rows);
    return serialized.sort(
      (a: any, b: any) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0),
    );
  }

  /** Direct merchant draft or legacy copy: the proposition, its first message, its first
   * follow-up version, journal and outbox row commit together or not at all. */
  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async createPropositionWithFollowup(
    input: CreatePropositionWithFollowupInput,
    @MedusaContext() context: Context = {},
  ): Promise<any> {
    const [created] = await this.__container__.b2bPropositionService.create(
      [this.initialLifecycle_(input.proposition)],
      context,
    );
    await this.advisoryLock_(`b2b-proposition-followup:${created.id}`, context);
    const row = await this.baseRepository_.serialize(created);
    let messageId: string | null = null;
    if (input.message?.text) {
      const [message] = await this.__container__.b2bQuoteMessageService.create(
        [{ ...input.message, quote_id: row.id, revision: row.revision }],
        context,
      );
      messageId = message.id;
    }
    await this.salesFactsAdapter?.created(row, input.actor, context);
    const init = planInitialFollowup(row, input.actor);
    if (!init) return row;
    if (row.status === "published")
      init.events.push(propositionPublishedEvent(row));
    if (messageId && init.entries[0]) init.entries[0].message_id = messageId;
    return (await this.applyFollowupPlan_(row.id, init, {}, context))
      .proposition;
  }

  /** Commercial fact and its follow-up reaction in one transaction. Under the proposition
   * lock, the fresh row must still have the revision (and status) the caller checked, and
   * the commercial update must be a permitted transition from it; a message keeps the
   * revision its author saw. A confirmation replayed by its own attempt writes nothing.
   * While the proposition's transfer is not finalized, only the commercial update is written. */
  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async applyCommercialFact(
    input: CommercialFactInput,
    @MedusaContext() context: Context = {},
  ): Promise<CommercialFactResult> {
    const row = await this.lockedProposition_(
      input.id,
      input.company_id,
      context,
    );
    if (
      input.update &&
      ("stage" in input.update || "engaged_at" in input.update)
    )
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Lifecycle fields are server controlled",
      );
    const update = { ...(input.update ?? {}) };
    // Working revisions never overwrite the customer's last published offer.
    if (update.status === "draft" && row.published_snapshot)
      update.published_snapshot = row.published_snapshot;
    if (confirmedReplay(row, update, input.expect))
      return {
        proposition: row,
        message_id: null,
        entry_ids: [],
        event_ids: [],
        replayed: true,
      };
    assertCommercialWrite(row, update, input.expect, !!input.message?.text);
    Object.assign(
      update,
      lifecyclePatch(
        row,
        { ...row, ...update },
        { now: input.now, fact: input.fact },
      ),
    );
    const next = { ...row, ...update };
    let messageId: string | null = null;
    if (input.message?.text) {
      const [message] = await this.__container__.b2bQuoteMessageService.create(
        [{ ...input.message, quote_id: row.id, revision: row.revision }],
        context,
      );
      messageId = message.id;
    }
    const plan = (await this.followupStarted_(row, context))
      ? planCommercialFact(next, input.fact, input.actor, {
          now: input.now,
          payment_due: input.payment_due,
          message_id: messageId,
        })
      : null;
    const actualPlan = plan ?? { patch: {}, entries: [], events: [] };
    if (input.fact === "published")
      actualPlan.events.push(propositionPublishedEvent(next));
    const applied = await this.applyFollowupPlan_(
      row.id,
      actualPlan,
      update,
      context,
    );
    await this.salesFactsAdapter?.applied(applied.proposition, input, context);
    return { ...applied, message_id: messageId };
  }

  /** Manual follow-up change. 409 follow_up_version_conflict on a stale version. Status,
   * commercial revision, publication and Cart stay untouched. */
  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async changeFollowup(
    input: {
      id: string;
      company_id: string;
      change: Record<string, unknown>;
      actor: FollowupActorRef;
      payment_due?: boolean;
      now?: Date;
    },
    @MedusaContext() context: Context = {},
  ): Promise<any> {
    const row = await this.lockedProposition_(
      input.id,
      input.company_id,
      context,
    );
    if (!(await this.followupStarted_(row, context)))
      transferConflict(
        "transfer_incomplete",
        "The cart transfer is not finished; the follow-up has not started",
      );
    const plan = planFollowupChange(row, input.change, input.actor, {
      now: input.now,
      payment_due: input.payment_due,
    });
    return (await this.applyFollowupPlan_(row.id, plan, {}, context))
      .proposition;
  }

  /** Records a lazily observed expiry (marker, journal, outbox) without any other change. */
  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async recordFollowupExpiry(
    input: { id: string; company_id: string; now?: Date },
    @MedusaContext() context: Context = {},
  ): Promise<any> {
    return (
      await this.applyCommercialFact(
        {
          id: input.id,
          company_id: input.company_id,
          fact: null,
          actor: { type: "system", id: null },
          now: input.now,
        },
        context,
      )
    ).proposition;
  }

  /** Private merchant note. Author comes from the authenticated user, never the body. */
  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async addInternalNote(
    input: {
      id: string;
      company_id: string;
      author_user_id: string;
      text: string;
    },
    @MedusaContext() context: Context = {},
  ): Promise<any> {
    const row = await this.lockedProposition_(
      input.id,
      input.company_id,
      context,
    );
    const [note] = await this.__container__.b2bPropositionNoteService.create(
      [
        {
          proposition_id: row.id,
          company_id: row.company_id,
          author_user_id: input.author_user_id,
          revision: row.revision,
          text: input.text,
        },
      ],
      context,
    );
    const f = followupOf(row);
    await this.__container__.b2bPropositionFollowupEntryService.create(
      [
        {
          proposition_id: row.id,
          company_id: row.company_id,
          kind: "note",
          fact: null,
          actor_type: "user",
          actor_id: input.author_user_id,
          revision: f.revision,
          version: f.version,
          from_state: null,
          to_state: null,
          message_id: null,
          note_id: note.id,
        },
      ],
      context,
    );
    await this.recordCommercialEvent_(
      noteAddedEvent({
        id: note.id,
        proposition_id: row.id,
        company_id: row.company_id,
        author_user_id: input.author_user_id,
        revision: row.revision,
      }),
      context,
    );
    return await this.baseRepository_.serialize(note);
  }

  @InjectManager()
  async listFollowupJournal(
    input: { id: string; company_id: string; offset: number; limit: number },
    @MedusaContext() context: Context = {},
  ): Promise<[any[], number]> {
    const [rows, count] =
      await this.__container__.b2bPropositionFollowupEntryService.listAndCount(
        { proposition_id: input.id, company_id: input.company_id },
        {
          skip: input.offset,
          take: input.limit,
          order: { created_at: "ASC", id: "ASC" },
        },
        context,
      );
    return [await this.baseRepository_.serialize(rows), count];
  }

  // Not listInternalNotes: that name is the generated method of the InternalNote model.
  @InjectManager()
  async listPropositionNotes(
    input: { id: string; company_id: string; offset: number; limit: number },
    @MedusaContext() context: Context = {},
  ): Promise<[any[], number]> {
    const [rows, count] =
      await this.__container__.b2bPropositionNoteService.listAndCount(
        { proposition_id: input.id, company_id: input.company_id },
        {
          skip: input.offset,
          take: input.limit,
          order: { created_at: "ASC", id: "ASC" },
        },
        context,
      );
    return [await this.baseRepository_.serialize(rows), count];
  }

  /** Removes a creation nobody worked on, with every row this module wrote for it. A
   * confirmed, linked, edited, followed-up, noted or answered proposition is refused with
   * 409 proposition_not_discardable and nothing is removed. Not used by the routes: an
   * ambiguous creation failure is reconciled by draft_order_id instead. */
  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async discardProposition(
    id: string,
    @MedusaContext() context: Context = {},
  ): Promise<void> {
    await this.advisoryLock_(`b2b-proposition-followup:${id}`, context);
    const c = this.__container__;
    const [found] = await c.b2bPropositionService.list(
      { id },
      { take: 1 },
      context,
    );
    if (!found) return;
    const row = await this.baseRepository_.serialize(found);
    const ids = async (svc: any, filters: Record<string, unknown>) =>
      (await svc.list(filters, { select: ["id"] }, context)).map(
        (r: any) => r.id,
      );
    const events = await ids(c.b2bCommercialEventService, {
      subject_type: "proposition",
      subject_id: id,
    });
    const entries = await ids(c.b2bPropositionFollowupEntryService, {
      proposition_id: id,
    });
    const notes = await ids(c.b2bPropositionNoteService, {
      proposition_id: id,
    });
    const authored = await c.b2bQuoteMessageService.list(
      { quote_id: id },
      { select: ["id", "author_id"] },
      context,
    );
    const messages = authored.map((m: any) => m.id);
    if (
      !discardable(row, {
        notes: notes.length,
        entries: entries.length,
        events: events.length,
        messages: authored,
      })
    )
      transferConflict(
        "proposition_not_discardable",
        "This proposition holds work that must be kept",
      );
    if (events.length)
      await c.b2bCommercialEventService.delete(events, context);
    if (entries.length)
      await c.b2bPropositionFollowupEntryService.delete(entries, context);
    if (notes.length) await c.b2bPropositionNoteService.delete(notes, context);
    if (messages.length)
      await c.b2bQuoteMessageService.delete(messages, context);
    await c.b2bPropositionService.delete([id], context);
  }

  /** Writes one plan: commercial update + follow-up columns, journal rows, outbox rows. */
  @InjectTransactionManager()
  protected async applyFollowupPlan_(
    id: string,
    plan: FollowupPlan,
    update: Record<string, unknown>,
    @MedusaContext() context: Context = {},
  ): Promise<Omit<CommercialFactResult, "message_id">> {
    const data = { ...update, ...plan.patch };
    const [proposition] = Object.keys(data).length
      ? await this.__container__.b2bPropositionService.update(
          [{ selector: { id }, data }],
          context,
        )
      : await this.__container__.b2bPropositionService.list(
          { id },
          { take: 1 },
          context,
        );
    const entries = plan.entries.length
      ? await this.__container__.b2bPropositionFollowupEntryService.create(
          plan.entries,
          context,
        )
      : [];
    const eventIds: string[] = [];
    for (const event of plan.events) {
      const recorded = await this.recordCommercialEvent_(event, context);
      if (recorded.created) eventIds.push(recorded.event.id);
    }
    return {
      proposition: await this.baseRepository_.serialize(proposition),
      entry_ids: entries.map((e: any) => e.id),
      event_ids: eventIds,
    };
  }

  /** Follow-up exists once the proposition's transfer (if any) is finalized. */
  @InjectTransactionManager()
  protected async followupStarted_(
    row: any,
    @MedusaContext() context: Context = {},
  ): Promise<boolean> {
    if (!row.transfer_id) return true;
    const [transfer] = await this.__container__.b2bCartTransferService.list(
      { id: row.transfer_id },
      { take: 1 },
      context,
    );
    return !!transfer?.settled_at && transfer.state === "committed";
  }

  /** Serializes follow-up writers of one proposition and checks its Company. */
  @InjectTransactionManager()
  protected async lockedProposition_(
    id: string,
    companyId: string,
    @MedusaContext() context: Context = {},
  ): Promise<any> {
    await this.advisoryLock_(`b2b-proposition-followup:${id}`, context);
    const [row] = await this.__container__.b2bPropositionService.list(
      { id },
      { take: 1 },
      context,
    );
    if (!row || row.company_id !== companyId)
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        "Proposition not found",
      );
    return await this.baseRepository_.serialize(row);
  }

  /** Outbox write: server-controlled name, idempotent on dedupe_key. Records only; no send.
   * An existing row is returned as is (first payload kept) and flagged as not created. */
  @InjectTransactionManager()
  protected async recordCommercialEvent_(
    event: CommercialEventInput,
    @MedusaContext() context: Context = {},
  ): Promise<{ event: any; created: boolean }> {
    if (!COMMERCIAL_EVENT_NAMES.includes(event.name))
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Unknown commercial event ${event.name}`,
      );
    const events = this.__container__.b2bCommercialEventService;
    const [existing] = await events.list(
      { dedupe_key: event.dedupe_key },
      { take: 1 },
      context,
    );
    if (existing) return { event: existing, created: false };
    const [created] = await events.create([event], context);
    await this.salesFactsAdapter?.event(event, context);
    return { event: created, created: true };
  }

  protected initialLifecycle_(input: Record<string, unknown>) {
    if ("stage" in input || "engaged_at" in input)
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Lifecycle fields are server controlled",
      );
    if (input.origin === "customer" && !input.customer_id)
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "A customer request requires its authenticated customer",
      );
    return { ...input, ...lifecyclePatch(null, input) };
  }

  protected assertFence_(row: any, version: number, from: string[]) {
    if (row.operation_version !== version)
      transferConflict(
        "transfer_fenced",
        "Another worker took over this transfer",
      );
    if (!from.includes(row.state))
      transferConflict(
        "transfer_state_changed",
        `Transfer is ${row.state}, expected ${from.join("|")}`,
      );
  }

  @InjectTransactionManager()
  protected async lockedTransfer_(
    id: string,
    @MedusaContext() context: Context = {},
  ) {
    await this.advisoryLock_(`b2b-cart-transfer:${id}`, context);
    const [row] = await this.__container__.b2bCartTransferService.list(
      { id },
      { take: 1 },
      context,
    );
    if (!row)
      throw new MedusaError(MedusaError.Types.NOT_FOUND, "Transfer not found");
    return row;
  }

  @InjectTransactionManager()
  protected async advisoryLock_(
    key: string,
    @MedusaContext() context: Context = {},
  ): Promise<void> {
    await (context.transactionManager as any).execute(
      "select pg_advisory_xact_lock(hashtextextended(?, 0))",
      [key],
    );
  }
}
