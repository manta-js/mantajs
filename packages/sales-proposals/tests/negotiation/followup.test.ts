import assert from "node:assert/strict";
import test from "node:test";
import { MedusaError } from "@medusajs/framework/utils";
import {
  adminFollowupView,
  FOLLOWUP_VERSION_CONFLICT,
  followupColumns,
  planCommercialFact,
  planFollowupChange,
  planInitialFollowup,
  schedulePaymentDue,
  storeFollowup,
  type FollowupPlan,
} from "../../src/negotiation/lib/followup";
import {
  COMMERCIAL_EVENT_NAMES,
  FOLLOWUP_CHANGED,
  NOTE_ADDED,
  noteAddedEvent,
} from "../../src/modules/b2b-proposition-management/commercial-events";
// Persistence plans of the follow-up: what the service writes in one transaction.
const now = new Date("2026-11-16T10:00:00.000Z");
const row = {
  id: "prop_1",
  company_id: "comp_1",
  status: "published",
  stage: "negotiation",
  revision: 2,
  expires_at: "2026-12-01T00:00:00Z",
  follow_up_version: 3,
  follow_up_revision: 2,
  intent: "quote",
  follow_up_action: "await_customer_response",
  follow_up_due_at: new Date("2026-11-18T09:00:00Z"),
  assignee_user_id: "user_1",
  follow_up_expired_at: null as Date | null,
};
const user = { type: "user", id: "user_1" } as const;
const customer = { type: "customer", id: "cus_1" } as const;
const apply = (p: Record<string, any>, plan: FollowupPlan) => ({ ...p, ...plan.patch });
const onlyFollowupColumns = (plan: FollowupPlan) =>
  assert.deepEqual(
    Object.keys(plan.patch).filter((k) => !(followupColumns as readonly string[]).includes(k)),
    [],
    "a follow-up plan never writes status, revision, prices or the Cart",
  );

test("a stale version is a 409 follow_up_version_conflict, checked on the stored version", () => {
  assert.throws(
    () => planFollowupChange(row, { expected_version: 2, assignee_user_id: "user_2" }, user, { now }),
    (e: any) =>
      e.type === MedusaError.Types.CONFLICT && e.code === FOLLOWUP_VERSION_CONFLICT,
  );
  assert.throws(
    () => planFollowupChange(row, { expected_version: "3" }, user, { now }),
    (e: any) => e.type === MedusaError.Types.INVALID_DATA,
  );
  assert.throws(
    () => planFollowupChange(row, { expected_version: 3, action: "prepare_offer" }, user, { now }),
    (e: any) => e.type === MedusaError.Types.INVALID_DATA,
  );
});

test("due date and assignee changes bump the follow-up version, never the revision", () => {
  for (const change of [
    { expected_version: 3, due_at: "2026-11-20T09:00:00Z" },
    { expected_version: 3, assignee_user_id: "user_2" },
  ]) {
    const plan = planFollowupChange(row, change, user, { now });
    onlyFollowupColumns(plan);
    assert.equal(plan.patch.follow_up_version, 4);
    assert.equal(plan.patch.follow_up_revision, 2);
    assert.equal(plan.patch.follow_up_action, "await_customer_response");
    assert.equal(plan.entries.length, 1);
    const [entry] = plan.entries;
    assert.equal(entry.kind, "change");
    assert.equal(entry.actor_type, "user");
    assert.equal(entry.actor_id, "user_1");
    assert.equal(entry.from_state?.version, 3);
    assert.equal(entry.to_state?.version, 4);
    assert.equal(entry.revision, 2);
    assert.deepEqual(
      plan.events.map((e) => [e.name, e.dedupe_key]),
      [[FOLLOWUP_CHANGED, `${FOLLOWUP_CHANGED}:prop_1:4`]],
    );
  }
  const due = planFollowupChange(
    row,
    { expected_version: 3, due_at: "2026-11-20T10:00:00+01:00" },
    user,
    { now },
  );
  assert.equal(
    (due.patch.follow_up_due_at as Date).toISOString(),
    "2026-11-20T09:00:00.000Z",
  );
  assert.equal(due.entries[0].from_state?.due_at, "2026-11-18T09:00:00.000Z");
  assert.equal(due.entries[0].to_state?.due_at, "2026-11-20T09:00:00.000Z");
});

test("a change that changes nothing writes nothing", () => {
  const plan = planFollowupChange(row, { expected_version: 3, intent: "quote" }, user, { now });
  assert.deepEqual(plan, { patch: {}, entries: [], events: [] });
});

test("a retag is journaled with old and new intent; legacy rows stay null otherwise", () => {
  const legacy = { ...row, intent: null };
  const retag = planFollowupChange(legacy, { expected_version: 3, intent: "prepared_order" }, user, { now });
  assert.equal(retag.patch.intent, "prepared_order");
  assert.equal(retag.entries[0].from_state?.intent, null);
  assert.equal(retag.entries[0].to_state?.intent, "prepared_order");
  const assign = planFollowupChange(legacy, { expected_version: 3, assignee_user_id: "user_2" }, user, { now });
  assert.equal(assign.patch.intent, null);
});

test("a customer message stops the reminder and asks the merchant to review it", () => {
  const plan = planCommercialFact(row, "customer_message", customer, {
    now,
    message_id: "msg_1",
  });
  onlyFollowupColumns(plan);
  assert.equal(plan.patch.follow_up_action, "review_customer_message");
  assert.equal(plan.patch.follow_up_due_at, null);
  assert.equal(plan.patch.follow_up_state, "open");
  const [entry] = plan.entries;
  assert.equal(entry.kind, "message");
  assert.equal(entry.message_id, "msg_1");
  assert.equal(entry.actor_type, "customer");
  assert.equal(entry.actor_id, "cus_1");
  const [event] = plan.events;
  assert.equal(event.payload.cancel_reminders, true);
  assert.equal(event.payload.reminder, null);
  assert.equal(event.payload.expected_actor, "merchant");
  assert.equal(event.payload.fact, "customer_message");
});

test("a merchant message is journaled without changing who acts", () => {
  const plan = planCommercialFact(row, null, user, { now, message_id: "msg_2" });
  assert.deepEqual(plan.patch, {});
  assert.deepEqual(plan.events, []);
  assert.equal(plan.entries.length, 1);
  assert.equal(plan.entries[0].message_id, "msg_2");
  assert.equal(plan.entries[0].to_state?.action, "await_customer_response");
  assert.deepEqual(planCommercialFact(row, null, user, { now }), {
    patch: {},
    entries: [],
    events: [],
  });
});

test("a customer message after closure opens a review without reopening the offer", () => {
  const closed = {
    ...row,
    status: "confirmed",
    follow_up_action: null,
    follow_up_due_at: null,
    follow_up_version: 5,
  };
  const plan = planCommercialFact(closed, "customer_message", customer, {
    now,
    message_id: "msg_3",
  });
  onlyFollowupColumns(plan);
  assert.equal(plan.patch.follow_up_action, "review_customer_message");
  assert.equal(plan.patch.follow_up_state, "open");
  assert.equal(plan.patch.follow_up_version, 6);
  assert.deepEqual(storeFollowup(apply(closed, plan), { now }), {
    expected_actor: "merchant",
  });
});

test("expiry is recorded once by the first write that observes it; publish resets it", () => {
  const expired = { ...row, expires_at: "2026-11-15T00:00:00Z" };
  const plan = planFollowupChange(
    expired,
    { expected_version: 3, assignee_user_id: "user_2" },
    user,
    { now },
  );
  assert.deepEqual(
    plan.entries.map((e) => [e.kind, e.actor_type, e.version]),
    [
      ["expiry", "system", 4],
      ["change", "user", 5],
    ],
  );
  assert.equal(plan.entries[0].fact, "expired");
  assert.equal(plan.patch.follow_up_expired_at, now);
  assert.equal(plan.patch.follow_up_action, null);
  assert.equal(plan.patch.follow_up_version, 5);
  assert.deepEqual(
    plan.events.map((e) => e.dedupe_key),
    [`${FOLLOWUP_CHANGED}:prop_1:4`, `${FOLLOWUP_CHANGED}:prop_1:5`],
  );
  assert.equal(plan.events[0].payload.cancel_reminders, true);

  const recorded = apply(expired, plan);
  const again = planFollowupChange(
    recorded,
    { expected_version: 5, assignee_user_id: "user_3" },
    user,
    { now },
  );
  assert.deepEqual(again.entries.map((e) => e.kind), ["change"]);
  assert.equal("follow_up_expired_at" in again.patch, false);
  assert.throws(() =>
    planFollowupChange(recorded, { expected_version: 5, action: "follow_up_customer" }, user, { now }),
  );

  const republished = planCommercialFact(
    { ...recorded, expires_at: "2026-12-10T00:00:00Z" },
    "published",
    user,
    { now },
  );
  assert.equal(republished.patch.follow_up_expired_at, null);
  assert.equal(republished.patch.follow_up_action, "await_customer_response");
  assert.deepEqual(republished.entries.map((e) => e.kind), ["fact"]);
});

test("confirmation closes the follow-up unless the schedule makes a payment due", () => {
  const confirmed = { ...row, status: "confirmed" };
  const closed = planCommercialFact(confirmed, "confirmed", customer, { now });
  assert.equal(closed.patch.follow_up_action, null);
  assert.equal(closed.patch.follow_up_state, "closed");
  assert.equal(closed.events[0].payload.expected_actor, null);
  assert.deepEqual(storeFollowup(apply(confirmed, closed), { now }), {
    expected_actor: null,
  });

  const due = planCommercialFact(confirmed, "confirmed", customer, {
    now,
    payment_due: true,
  });
  assert.equal(due.patch.follow_up_action, "await_payment");
  assert.equal(due.patch.follow_up_state, "open");
  assert.equal(due.events[0].payload.expected_actor, "customer");
  assert.deepEqual(storeFollowup(apply(confirmed, due), { now, payment_due: true }), {
    expected_actor: "customer",
  });
  // Once nothing is due any more, the stale action is no longer shown to the buyer.
  assert.deepEqual(storeFollowup(apply(confirmed, due), { now }), {
    expected_actor: null,
  });
});

test("refusal and withdrawal close the follow-up and touch nothing else", () => {
  for (const [status, fact] of [
    ["customer_rejected", "rejected"],
    ["merchant_rejected", "rejected"],
    ["withdrawn", "withdrawn"],
  ] as const) {
    const plan = planCommercialFact({ ...row, status }, fact, user, { now });
    onlyFollowupColumns(plan);
    assert.equal(plan.patch.follow_up_action, null);
    assert.equal(plan.patch.follow_up_due_at, null);
    assert.equal(plan.patch.follow_up_state, "closed");
    assert.equal(plan.events[0].payload.cancel_reminders, true);
  }
  assert.throws(() => planCommercialFact(row, "withdrawn", user, { now }));
});

test("a revision change follows the new revision without inventing a deadline", () => {
  const edited = { ...row, status: "draft", revision: 3 };
  const plan = planCommercialFact(edited, "revision_changed", user, { now });
  assert.equal(plan.patch.follow_up_revision, 3);
  assert.equal(plan.patch.follow_up_action, "prepare_offer");
  assert.equal(plan.patch.follow_up_due_at, null);
  assert.equal(plan.entries[0].revision, 3);
});

test("private preparation is inactive; a customer request starts follow-up at version 1", () => {
  const created = { id: "prop_2", company_id: "comp_1", status: "draft", revision: 1,
    follow_up_version: 1, intent: "quote" };
  const plan = planInitialFollowup(created, user, { now })!;
  assert.equal(plan.patch.follow_up_revision, 1);
  assert.equal(plan.patch.follow_up_state, "inactive");
  assert.equal(plan.patch.follow_up_action, null);
  assert.equal(plan.entries.length, 0);
  assert.equal(plan.events.length, 0);
  const requested = planInitialFollowup({ ...created, status: "requested" }, customer, { now })!;
  assert.equal(requested.patch.follow_up_version, 1);
  assert.equal(requested.patch.follow_up_action, "review_request");
  assert.equal(requested.entries[0].actor_type, "customer");
  assert.equal(planInitialFollowup({ ...created, status: "confirmed" }, user, { now }), null);
});

test("the store view exposes only the expected actor; the admin view the full state", () => {
  assert.deepEqual(storeFollowup(row, { now }), { expected_actor: "customer" });
  const admin = adminFollowupView(row, { now });
  assert.equal(admin.version, 3);
  assert.equal(admin.revision, 2);
  assert.equal(admin.assignee_user_id, "user_1");
  assert.equal(admin.due_at, "2026-11-18T09:00:00.000Z");
  assert.equal(admin.expected_actor, "customer");
  assert.equal(admin.state, "open");
  assert.equal(admin.expired, false);
  assert.ok(admin.allowed_actions.includes("follow_up_customer"));
  const legacy = adminFollowupView(
    { ...row, follow_up_version: undefined, follow_up_revision: undefined, intent: undefined },
    { now },
  );
  assert.equal(legacy.version, 1);
  assert.equal(legacy.revision, 2);
  assert.equal(legacy.intent, null);
});

test("a payment is due only for past instalments not covered by authorizations", () => {
  const past = "2026-11-10T00:00:00Z";
  const future = "2026-12-10T00:00:00Z";
  const view = (installments: unknown[], authorized = 0, status = "active") => ({
    schedule: { status },
    installments,
    totals: { authorized },
  });
  assert.equal(schedulePaymentDue(null, now), false);
  assert.equal(schedulePaymentDue({}, now), false);
  assert.equal(
    schedulePaymentDue(view([{ due_at: past, amount: 100, paid: 0 }], 0, "canceled"), now),
    false,
  );
  assert.equal(schedulePaymentDue(view([{ due_at: past, amount: 100, paid: 0 }]), now), true);
  assert.equal(schedulePaymentDue(view([{ due_at: future, amount: 100, paid: 0 }]), now), false);
  assert.equal(schedulePaymentDue(view([{ due_at: null, amount: 100, paid: 0 }]), now), false);
  assert.equal(schedulePaymentDue(view([{ due_at: past, amount: 100, paid: 0 }], 100), now), false);
  assert.equal(schedulePaymentDue(view([{ due_at: past, amount: 100, paid: 40 }], 50), now), true);
  assert.equal(
    schedulePaymentDue(view([{ due_at: past, amount: 100, paid: 0, remaining: 0 }]), now),
    false,
  );
});

test("follow-up and note facts are allowed outbox names; note text never enters them", () => {
  assert.ok(COMMERCIAL_EVENT_NAMES.includes(FOLLOWUP_CHANGED));
  assert.ok(COMMERCIAL_EVENT_NAMES.includes(NOTE_ADDED));
  const event = noteAddedEvent({
    id: "note_1",
    proposition_id: "prop_1",
    company_id: "comp_1",
    author_user_id: "user_1",
    revision: 2,
  });
  assert.equal(event.dedupe_key, `${NOTE_ADDED}:note_1`);
  assert.deepEqual(Object.keys(event.payload).sort(), [
    "author_user_id",
    "company_id",
    "note_id",
    "proposition_id",
    "revision",
  ]);
});
