import { MedusaError } from "@medusajs/framework/utils";
import { conflict } from "./policy";
import { lifecycleOf } from "./lifecycle";
import {
  allowedFollowupActions,
  isPropositionExpired,
  proposeFollowupChange,
  reactToCommercialFact,
  storeFollowupView,
  type CommercialFact,
  type Followup,
  type FollowupContext,
  type FollowupEvolution,
  type PropositionStatus,
} from "./followup-policy";
import {
  followupChangedEvent,
  type CommercialEventInput,
} from "../../modules/b2b-proposition-management/commercial-events";
// Persistence plan of the commercial follow-up. Pure: the service applies the returned
// columns, journal rows and outbox rows in one transaction, under its advisory lock.

export const FOLLOWUP_VERSION_CONFLICT = "follow_up_version_conflict";
const closedStatuses = [
  "confirmed",
  "withdrawn",
  "cancelled",
  "customer_rejected",
  "merchant_rejected",
];
export const followupColumns = [
  "follow_up_state",
  "follow_up_version",
  "follow_up_revision",
  "follow_up_action",
  "follow_up_due_at",
  "assignee_user_id",
  "follow_up_expired_at",
  "intent",
] as const;

export type FollowupActorRef = {
  type: "user" | "customer" | "system";
  id: string | null;
};
export type FollowupState = {
  state: "inactive" | "open" | "closed";
  version: number;
  revision: number;
  intent: string | null;
  action: string | null;
  expected_actor: string | null;
  assignee_user_id: string | null;
  due_at: string | null;
};
export type FollowupEntryInput = {
  proposition_id: string;
  company_id: string;
  kind: "change" | "fact" | "expiry" | "message" | "note";
  fact: string | null;
  actor_type: FollowupActorRef["type"];
  actor_id: string | null;
  revision: number;
  version: number;
  from_state: FollowupState | null;
  to_state: FollowupState | null;
  message_id: string | null;
  note_id: string | null;
};
export type FollowupPlan = {
  patch: Record<string, unknown>;
  entries: FollowupEntryInput[];
  events: CommercialEventInput[];
};
type Row = Record<string, any>;
type Options = {
  now?: Date;
  payment_due?: boolean;
  message_id?: string | null;
};

const iso = (value: unknown) =>
  value ? new Date(value as string | Date).toISOString() : null;

export function followupOf(p: Row): Followup {
  return {
    version: p.follow_up_version ?? 1,
    revision: p.follow_up_revision ?? p.revision,
    intent: p.intent ?? null,
    action: p.follow_up_action ?? null,
    assignee_user_id: p.assignee_user_id ?? null,
    due_at: iso(p.follow_up_due_at),
  };
}
export function followupContext(
  p: Row,
  options: Options = {},
): FollowupContext {
  return {
    status: p.status,
    stage: lifecycleOf(p).stage,
    revision: p.revision,
    expires_at: p.expires_at ?? null,
    payment_due: options.payment_due === true,
    // No reminder sender exists yet: nothing is scheduled, older ones are still cancelled.
    reminders_enabled: false,
    now: options.now ?? new Date(),
  };
}
export function followupState(
  status: PropositionStatus,
  action: string | null,
): "open" | "closed" {
  return closedStatuses.includes(status) && !action ? "closed" : "open";
}
function stateOf(p: Row, f: Followup, ctx: FollowupContext): FollowupState {
  return {
    state:
      lifecycleOf(p).stage === "preparation"
        ? "inactive"
        : followupState(p.status, f.action),
    version: f.version,
    revision: f.revision,
    intent: f.intent,
    action: f.action,
    expected_actor: storeFollowupView(f, ctx).expected_actor,
    assignee_user_id: f.assignee_user_id,
    due_at: f.due_at,
  };
}
function columns(p: Row, f: Followup) {
  return {
    follow_up_state:
      lifecycleOf(p).stage === "preparation"
        ? "inactive"
        : followupState(p.status, f.action),
    follow_up_version: f.version,
    follow_up_revision: f.revision,
    follow_up_action: f.action,
    follow_up_due_at: f.due_at ? new Date(f.due_at) : null,
    assignee_user_id: f.assignee_user_id,
    intent: f.intent,
  };
}

/** Amount due now and not covered by an authorized request. Planned instalments (future
 * date or delivery event) do not make the customer the expected actor. */
export function schedulePaymentDue(view: any, now = new Date()): boolean {
  if (!view?.schedule || view.schedule.status === "canceled") return false;
  const due = (view.installments ?? [])
    .filter(
      (i: any) => i.due_at && new Date(i.due_at).getTime() <= now.getTime(),
    )
    .reduce(
      (sum: number, i: any) =>
        sum +
        Math.max(0, Number(i.remaining ?? Number(i.amount) - Number(i.paid))),
      0,
    );
  return due - Number(view.totals?.authorized ?? 0) > 1e-9;
}

class Planner {
  readonly entries: FollowupEntryInput[] = [];
  readonly events: CommercialEventInput[] = [];
  patch: Record<string, unknown> = {};
  current: Followup;
  constructor(
    public p: Row,
    readonly actor: FollowupActorRef,
    readonly options: Options,
  ) {
    this.current = followupOf(p);
  }
  get ctx() {
    return followupContext(this.p, this.options);
  }
  record(
    kind: FollowupEntryInput["kind"],
    fact: string | null,
    evolution: FollowupEvolution | null,
    from: Followup | null,
    extra: Partial<FollowupEntryInput> = {},
  ) {
    const ctx = this.ctx;
    const next = evolution?.followup ?? this.current;
    this.entries.push({
      proposition_id: this.p.id,
      company_id: this.p.company_id,
      kind,
      fact,
      actor_type: this.actor.type,
      actor_id: this.actor.id,
      revision: next.revision,
      version: next.version,
      from_state: from ? stateOf(this.p, from, ctx) : null,
      to_state: stateOf(this.p, next, ctx),
      message_id: null,
      note_id: null,
      ...extra,
    });
    if (evolution && (!from || next.version !== from.version))
      this.events.push(
        followupChangedEvent({
          proposition_id: this.p.id,
          company_id: this.p.company_id,
          version: next.version,
          revision: next.revision,
          intent: next.intent,
          action: next.action,
          expected_actor: evolution.expected_actor,
          assignee_user_id: next.assignee_user_id,
          due_at: next.due_at,
          fact,
          cancel_reminders: evolution.cancel_reminders,
          reminder: evolution.reminder,
        }),
      );
    if (evolution) {
      this.current = next;
      this.patch = { ...this.patch, ...columns(this.p, next) };
    }
  }
  /** A computed expiry is recorded once, by the first write that observes it. */
  expire() {
    if (this.p.follow_up_expired_at || !isPropositionExpired(this.ctx)) return;
    const from = this.current;
    const evolution = reactToCommercialFact(from, "expired", this.ctx);
    const at = this.ctx.now!;
    this.record("expiry", "expired", evolution, from, {
      actor_type: "system",
      actor_id: null,
    });
    this.patch.follow_up_expired_at = at;
  }
  plan(): FollowupPlan {
    return { patch: this.patch, entries: this.entries, events: this.events };
  }
}

function versionConflict(): never {
  throw new MedusaError(
    MedusaError.Types.CONFLICT,
    "This follow-up has changed; reload before continuing",
    FOLLOWUP_VERSION_CONFLICT,
  );
}

/** Manual change by a merchant user. The stale-version check uses the stored version,
 * before any lazily recorded expiry. Never touches status, revision or the Cart. */
export function planFollowupChange(
  p: Row,
  change: unknown,
  actor: FollowupActorRef,
  options: Options = {},
): FollowupPlan {
  if (!change || typeof change !== "object" || Array.isArray(change))
    conflict("Provide a follow-up change");
  if (lifecycleOf(p).stage === "preparation")
    conflict("Private preparations have no commercial follow-up");
  const input = change as Record<string, unknown>;
  if (!Number.isInteger(input.expected_version))
    conflict("expected_version must be an integer");
  if (input.expected_version !== followupOf(p).version) versionConflict();
  const planner = new Planner(p, actor, options);
  planner.expire();
  const from = planner.current;
  const evolution = proposeFollowupChange(
    from,
    { ...input, expected_version: from.version },
    planner.ctx,
  );
  if (evolution.followup.version !== from.version)
    planner.record("change", null, evolution, from);
  return planner.plan();
}

/** Reaction to a commercial fact. `p` is the row after the commercial update. A merchant
 * message is journaled without changing who is expected to act. */
export function planCommercialFact(
  p: Row,
  fact: CommercialFact | null,
  actor: FollowupActorRef,
  options: Options = {},
): FollowupPlan {
  if (lifecycleOf(p).stage === "preparation")
    return {
      patch: {
        follow_up_state: "inactive",
        follow_up_revision: p.revision,
        follow_up_action: null,
        follow_up_due_at: null,
        assignee_user_id: null,
      },
      entries: [],
      events: [],
    };
  const planner = new Planner(p, actor, options);
  // A new publication restarts expiry tracking for its own deadline.
  if (fact === "published") {
    planner.patch.follow_up_expired_at = null;
    planner.p = { ...p, follow_up_expired_at: null };
  } else planner.expire();
  const message = { message_id: options.message_id ?? null };
  if (!fact) {
    if (message.message_id)
      planner.record("message", null, null, null, message);
    return planner.plan();
  }
  const from = planner.current;
  const evolution = reactToCommercialFact(from, fact, planner.ctx);
  planner.record(
    fact === "customer_message" ? "message" : "fact",
    fact,
    evolution,
    from,
    message,
  );
  return planner.plan();
}

const initialFacts: Partial<Record<PropositionStatus, CommercialFact>> = {
  draft: "created",
  requested: "requested",
  published: "published",
  changes_requested: "changes_requested",
  withdrawn: "withdrawn",
  cancelled: "cancelled",
  customer_rejected: "rejected",
  merchant_rejected: "rejected",
};

/** First follow-up of a proposition, created with it or at transfer finalization. It keeps
 * the stored version (1 on a new row) so the first outbox row is version 1. */
export function planInitialFollowup(
  p: Row,
  actor: FollowupActorRef,
  options: Options = {},
): FollowupPlan | null {
  if (lifecycleOf(p).stage === "preparation")
    return {
      patch: {
        follow_up_state: "inactive",
        follow_up_revision: p.revision,
        follow_up_action: null,
        follow_up_due_at: null,
        assignee_user_id: null,
      },
      entries: [],
      events: [],
    };
  const fact = initialFacts[p.status as PropositionStatus];
  if (!fact) return null;
  const planner = new Planner(p, actor, options);
  const base: Followup = {
    ...planner.current,
    version: 0,
    revision: p.revision,
    action: null,
    due_at: null,
  };
  planner.current = base;
  const reacted = reactToCommercialFact(base, fact, planner.ctx);
  const evolution: FollowupEvolution = {
    ...reacted,
    followup: { ...reacted.followup, version: followupOf(p).version },
  };
  planner.record("fact", fact, evolution, null);
  return planner.plan();
}

/** Admin projection: full follow-up with what the merchant may set now. */
export function adminFollowupView(p: Row, options: Options = {}) {
  const ctx = followupContext(p, options);
  const f = followupOf(p);
  return {
    ...stateOf(p, f, ctx),
    expired: isPropositionExpired(ctx),
    expired_recorded_at: iso(p.follow_up_expired_at),
    allowed_actions: allowedFollowupActions(ctx),
  };
}
/** Store projection: who is expected to act, nothing else. */
export function storeFollowup(p: Row, options: Options = {}) {
  return storeFollowupView(followupOf(p), followupContext(p, options));
}
