import { conflict } from "./policy";
// Commercial follow-up (CRM) rules. Pure: no storage, notification, price or
// commercial revision change. The future service persists the returned state.
export const propositionStatuses = [
  "draft",
  "requested",
  "published",
  "changes_requested",
  "confirmed",
  "withdrawn",
  "cancelled",
  "customer_rejected",
  "merchant_rejected",
] as const;
export type PropositionStatus = (typeof propositionStatuses)[number];
export const propositionIntents = [
  "quote",
  "assistance",
  "prepared_order",
] as const;
export type PropositionIntent = (typeof propositionIntents)[number];
export type FollowupActor = "merchant" | "customer";
export const followupActions = {
  prepare_offer: "merchant",
  review_request: "merchant",
  review_customer_changes: "merchant",
  review_customer_message: "merchant",
  await_customer_response: "customer",
  follow_up_customer: "merchant",
  await_payment: "customer",
} as const satisfies Record<string, FollowupActor>;
export type FollowupAction = keyof typeof followupActions;
const actionNames = Object.keys(followupActions) as FollowupAction[];
export type Followup = Readonly<{
  version: number;
  // Commercial revision this follow-up refers to; never changed manually.
  revision: number;
  // null: legacy row never retagged; only an explicit retag sets it.
  intent: PropositionIntent | null;
  action: FollowupAction | null;
  assignee_user_id: string | null;
  due_at: string | null;
}>;
export type FollowupContext = Readonly<{
  status: PropositionStatus;
  stage?: "preparation" | "negotiation" | "ordered" | "closed";
  revision: number;
  expires_at?: string | Date | null;
  // Supplied by the Company Payment Options adapter, never inferred here.
  payment_due?: boolean;
  reminders_enabled?: boolean;
  now?: Date;
}>;
export type FollowupReminder = Readonly<{
  at: string;
  version: number;
  actor: FollowupActor;
}>;
export type FollowupEvolution = Readonly<{
  followup: Followup;
  expected_actor: FollowupActor | null;
  // Reminders are keyed by follow-up version: cancel every older one.
  cancel_reminders: boolean;
  reminder: FollowupReminder | null;
}>;
export type FollowupChange = {
  expected_version: number;
  action?: FollowupAction | null;
  assignee_user_id?: string | null;
  due_at?: string | null;
  intent?: PropositionIntent;
};
export type CommercialFact =
  | "created"
  | "requested"
  | "published"
  | "customer_message"
  | "revision_changed"
  | "changes_requested"
  | "confirmed"
  | "cancelled"
  | "withdrawn"
  | "rejected"
  | "expired";

const has = <T extends string>(
  list: readonly T[],
  value: unknown,
): value is T => (list as readonly unknown[]).includes(value);
const byStatus: Record<PropositionStatus, FollowupAction[]> = {
  draft: ["prepare_offer", "review_request", "review_customer_changes"],
  requested: ["prepare_offer", "review_request"],
  published: ["await_customer_response", "follow_up_customer"],
  changes_requested: ["prepare_offer", "review_customer_changes"],
  confirmed: [],
  cancelled: [],
  withdrawn: [],
  customer_rejected: [],
  merchant_rejected: [],
};
function readContext(ctx: FollowupContext) {
  if (!has(propositionStatuses, ctx.status))
    conflict(`Unknown proposition status ${String(ctx.status)}`);
  if (!Number.isInteger(ctx.revision) || ctx.revision < 1)
    conflict("Proposition revision must be a positive integer");
  return ctx.now ?? new Date();
}
export function isPropositionExpired(ctx: FollowupContext) {
  if (!["requested", "published", "changes_requested"].includes(ctx.status))
    return false;
  if (!ctx.expires_at) return false;
  return (
    new Date(ctx.expires_at).getTime() <= (ctx.now ?? new Date()).getTime()
  );
}
export function allowedFollowupActions(ctx: FollowupContext): FollowupAction[] {
  readContext(ctx);
  if (ctx.stage === "preparation" || ctx.status === "cancelled") return [];
  const base: FollowupAction[] = isPropositionExpired(ctx)
    ? []
    : ctx.status === "confirmed" && ctx.payment_due === true
      ? ["await_payment"]
      : byStatus[ctx.status];
  // A customer message can always be reviewed; it reopens no transition.
  return [...base, "review_customer_message"];
}
function parseDue(value: unknown, now: Date): string | null {
  if (value === null) return null;
  const match =
    typeof value === "string" &&
    /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.exec(
      value,
    );
  const time = match ? Date.parse(value as string) : NaN;
  if (!match || !Number.isFinite(time))
    conflict("due_at must be an explicit ISO 8601 date-time with offset");
  const [y, m, d] = [match[1], match[2], match[3]].map(Number);
  if (new Date(Date.UTC(y, m - 1, d)).getUTCDate() !== d)
    conflict("due_at is not a valid calendar date");
  if (time <= now.getTime()) conflict("due_at must be in the future");
  return new Date(time).toISOString();
}
function evolve(
  current: Followup,
  next: Followup,
  ctx: FollowupContext,
): FollowupEvolution {
  const changed = (Object.keys(next) as (keyof Followup)[]).some(
    (k) => next[k] !== current[k],
  );
  const followup = changed
    ? { ...next, version: current.version + 1 }
    : current;
  // Only an action still valid for the proposition can be expected or reminded.
  const actor = storeFollowupView(followup, ctx).expected_actor;
  return {
    followup,
    expected_actor: actor,
    cancel_reminders: changed,
    reminder:
      changed && actor && followup.due_at && ctx.reminders_enabled === true
        ? { at: followup.due_at, version: followup.version, actor }
        : null,
  };
}
const changeKeys = [
  "expected_version",
  "action",
  "assignee_user_id",
  "due_at",
  "intent",
] as const;
export function proposeFollowupChange(
  current: Followup,
  input: unknown,
  ctx: FollowupContext,
): FollowupEvolution {
  const now = readContext(ctx);
  if (!input || typeof input !== "object" || Array.isArray(input))
    conflict("Provide a follow-up change");
  const change = input as Record<string, unknown>;
  const unknown = Object.keys(change).filter((k) => !has(changeKeys, k));
  if (unknown.length)
    conflict(`Unsupported follow-up fields: ${unknown.join(", ")}`);
  if (!Number.isInteger(change.expected_version))
    conflict("expected_version must be an integer");
  if (change.expected_version !== current.version)
    conflict("This follow-up has changed; reload before continuing");
  if (ctx.revision !== current.revision)
    conflict("The commercial revision changed; reload the follow-up");
  const rawAction = "action" in change ? change.action : current.action;
  if (rawAction !== null && !has(actionNames, rawAction))
    conflict("Unknown follow-up action");
  const action = rawAction as FollowupAction | null;
  const rawAssignee =
    "assignee_user_id" in change
      ? change.assignee_user_id
      : current.assignee_user_id;
  if (
    rawAssignee !== null &&
    (typeof rawAssignee !== "string" || !rawAssignee.trim())
  )
    conflict("assignee_user_id must be a non-empty string or null");
  const assignee = rawAssignee as string | null;
  const rawIntent = "intent" in change ? change.intent : current.intent;
  if (
    !has(propositionIntents, rawIntent) &&
    ("intent" in change || rawIntent !== null)
  )
    conflict("Unknown proposition intent");
  const intent = rawIntent as PropositionIntent | null;
  const due =
    "due_at" in change
      ? parseDue(change.due_at, now)
      : action === current.action
        ? current.due_at
        : null;
  if (!action && due) conflict("A due date requires a next action");
  if (
    action &&
    ("action" in change || "due_at" in change) &&
    !allowedFollowupActions(ctx).includes(action)
  )
    conflict(
      `Cannot set ${action} on a ${isPropositionExpired(ctx) ? "expired" : ctx.status} proposition`,
    );
  return evolve(
    current,
    { ...current, action, assignee_user_id: assignee, intent, due_at: due },
    ctx,
  );
}
const factStatuses: Partial<Record<CommercialFact, PropositionStatus[]>> = {
  created: ["draft"],
  requested: ["requested"],
  published: ["published"],
  revision_changed: ["draft"],
  changes_requested: ["changes_requested"],
  confirmed: ["confirmed"],
  cancelled: ["cancelled"],
  withdrawn: ["withdrawn"],
  rejected: ["customer_rejected", "merchant_rejected"],
};
function factAction(
  fact: CommercialFact,
  current: Followup,
  ctx: FollowupContext,
): FollowupAction | null {
  if (ctx.stage === "preparation") return null;
  switch (fact) {
    case "created":
      return "prepare_offer";
    case "requested":
      return "review_request";
    case "published":
      return "await_customer_response";
    case "customer_message":
      return "review_customer_message";
    case "changes_requested":
      return "review_customer_changes";
    case "revision_changed":
      return current.action === "review_request" ||
        current.action === "review_customer_changes"
        ? current.action
        : "prepare_offer";
    case "confirmed":
      return ctx.payment_due === true ? "await_payment" : null;
    default:
      return null;
  }
}
export function reactToCommercialFact(
  current: Followup,
  fact: CommercialFact,
  ctx: FollowupContext,
): FollowupEvolution {
  readContext(ctx);
  const statuses = factStatuses[fact];
  if (
    fact === "expired"
      ? !isPropositionExpired(ctx)
      : statuses && !statuses.includes(ctx.status)
  )
    conflict(`Fact ${fact} does not match a ${ctx.status} proposition`);
  if (fact === "revision_changed" && ctx.revision <= current.revision)
    conflict("A revision change requires a newer commercial revision");
  // Facts never invent a deadline: previous reminders stop with the old due date.
  return evolve(
    current,
    {
      ...current,
      revision: ctx.revision,
      action: factAction(fact, current, ctx),
      due_at: null,
    },
    ctx,
  );
}
// Store projection: only who is expected to act, never assignee, due or version.
export function storeFollowupView(
  followup: Followup,
  ctx: FollowupContext,
): { expected_actor: FollowupActor | null } {
  const active =
    !!followup.action &&
    followup.revision === ctx.revision &&
    allowedFollowupActions(ctx).includes(followup.action);
  return {
    expected_actor: active ? followupActions[followup.action!] : null,
  };
}
