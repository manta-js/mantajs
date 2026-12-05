import assert from "node:assert/strict";
import test from "node:test";
import {
  allowedFollowupActions,
  type Followup,
  type FollowupContext,
  proposeFollowupChange,
  reactToCommercialFact,
  storeFollowupView,
} from "../../src/negotiation/lib/followup-policy";
const now = new Date("2026-11-16T10:00:00.000Z");
const later = "2026-11-20T09:00:00Z";
const base: Followup = {
  version: 3,
  revision: 2,
  intent: "quote",
  action: "await_customer_response",
  assignee_user_id: "user_1",
  due_at: "2026-11-18T09:00:00.000Z",
};
const published: FollowupContext = {
  status: "published",
  revision: 2,
  expires_at: "2026-12-01T00:00:00Z",
  reminders_enabled: true,
  now,
};
test("actions follow status, expiration and the supplied payment context", () => {
  assert.deepEqual(allowedFollowupActions(published), [
    "await_customer_response",
    "follow_up_customer",
    "review_customer_message",
  ]);
  assert.deepEqual(
    allowedFollowupActions({ ...published, expires_at: "2026-11-01T00:00:00Z" }),
    ["review_customer_message"],
  );
  for (const status of [
    "withdrawn",
    "customer_rejected",
    "merchant_rejected",
    "confirmed",
  ] as const)
    assert.deepEqual(allowedFollowupActions({ status, revision: 2, now }), [
      "review_customer_message",
    ]);
  assert.ok(
    allowedFollowupActions({
      status: "confirmed",
      revision: 2,
      payment_due: true,
      now,
    }).includes("await_payment"),
  );
  assert.throws(() =>
    allowedFollowupActions({ status: "expired" as any, revision: 2, now }),
  );
});
test("a manual change validates version, action, due date and strict fields", () => {
  const change = (input: unknown, ctx: FollowupContext = published) =>
    proposeFollowupChange(base, input, ctx);
  assert.throws(() => change({ expected_version: 2, action: "follow_up_customer" }), /reload/);
  assert.throws(() => change({ expected_version: 3, action: "prepare_offer" }), /Cannot set/);
  assert.throws(() => change({ expected_version: 3, action: "unknown" }));
  assert.throws(() => change({ expected_version: 3, due_at: "2026-11-20" }), /ISO/);
  assert.throws(() => change({ expected_version: 3, due_at: "2026-02-30T09:00:00Z" }));
  assert.throws(() => change({ expected_version: 3, due_at: "2026-11-01T09:00:00Z" }), /future/);
  assert.throws(() => change({ expected_version: 3, action: null, due_at: later }), /requires/);
  assert.throws(() => change({ expected_version: 3, assignee_user_id: " " }));
  assert.throws(() => change({ expected_version: 3, intent: "rfq" }));
  for (const forbidden of ["revision", "status", "origin", "unit_price", "version"])
    assert.throws(
      () => change({ expected_version: 3, [forbidden]: 1 }),
      /Unsupported/,
    );
  assert.throws(
    () => change({ expected_version: 3 }, { ...published, revision: 3 }),
    /revision changed/,
  );
  const result = change({
    expected_version: 3,
    action: "follow_up_customer",
    due_at: "2026-11-20T10:00:00+01:00",
  });
  assert.deepEqual(result.followup, {
    ...base,
    version: 4,
    action: "follow_up_customer",
    due_at: later.replace("Z", ".000Z"),
  });
  assert.equal(result.expected_actor, "merchant");
  assert.equal(result.cancel_reminders, true);
  assert.deepEqual(result.reminder, {
    at: "2026-11-20T09:00:00.000Z",
    version: 4,
    actor: "merchant",
  });
});
test("retag and reassignment keep revision and provenance without transition", () => {
  const ctx = { ...published, expires_at: "2026-11-01T00:00:00Z" };
  const result = proposeFollowupChange(
    base,
    { expected_version: 3, intent: "prepared_order", assignee_user_id: "user_2" },
    ctx,
  );
  assert.equal(result.followup.version, 4);
  assert.equal(result.followup.intent, "prepared_order");
  assert.equal(result.followup.assignee_user_id, "user_2");
  assert.equal(result.followup.revision, 2);
  assert.equal(result.followup.action, base.action);
  assert.equal(result.expected_actor, null, "expiry still hides stale action");
  assert.equal(result.reminder, null, "no reminder for an inactive action");
  assert.deepEqual(Object.keys(result).sort(), [
    "cancel_reminders",
    "expected_actor",
    "followup",
    "reminder",
  ]);
  const same = proposeFollowupChange(base, { expected_version: 3, intent: "quote" }, published);
  assert.equal(same.followup, base);
  assert.equal(same.cancel_reminders, false);
});
test("a legacy follow-up keeps intent null until an explicit retag", () => {
  const legacy: Followup = { ...base, intent: null };
  const kept = proposeFollowupChange(
    legacy,
    { expected_version: 3, assignee_user_id: "user_2" },
    published,
  );
  assert.equal(kept.followup.intent, null);
  assert.equal(
    reactToCommercialFact(legacy, "customer_message", published).followup.intent,
    null,
  );
  assert.throws(() =>
    proposeFollowupChange(legacy, { expected_version: 3, intent: null }, published),
  );
  const retagged = proposeFollowupChange(
    legacy,
    { expected_version: 3, intent: "assistance" },
    published,
  );
  assert.equal(retagged.followup.intent, "assistance");
  assert.equal(retagged.followup.revision, legacy.revision);
});
test("await_payment is refused unless payment is declared due", () => {
  const confirmed: Followup = { ...base, action: null, due_at: null };
  const ctx: FollowupContext = { status: "confirmed", revision: 2, now };
  assert.throws(() =>
    proposeFollowupChange(confirmed, { expected_version: 3, action: "await_payment" }, ctx),
  );
  assert.equal(
    proposeFollowupChange(
      confirmed,
      { expected_version: 3, action: "await_payment" },
      { ...ctx, payment_due: true },
    ).expected_actor,
    "customer",
  );
  assert.equal(reactToCommercialFact(base, "confirmed", ctx).followup.action, null);
  assert.equal(
    reactToCommercialFact(base, "confirmed", { ...ctx, payment_due: true }).followup
      .action,
    "await_payment",
  );
});
test("business facts drive the next action and stop obsolete reminders", () => {
  const draft: FollowupContext = { status: "draft", revision: 2, now };
  assert.equal(reactToCommercialFact(base, "created", draft).followup.action, "prepare_offer");
  assert.equal(
    reactToCommercialFact(base, "requested", { status: "requested", revision: 2, now })
      .followup.action,
    "review_request",
  );
  const message = reactToCommercialFact(base, "customer_message", published);
  assert.equal(message.followup.action, "review_customer_message");
  assert.equal(message.followup.due_at, null);
  assert.equal(message.cancel_reminders, true);
  assert.equal(message.reminder, null);
  assert.equal(message.expected_actor, "merchant");
  const changes = reactToCommercialFact(base, "changes_requested", {
    status: "changes_requested",
    revision: 2,
    now,
  });
  assert.equal(changes.followup.action, "review_customer_changes");
  const edited = reactToCommercialFact(changes.followup, "revision_changed", {
    status: "draft",
    revision: 3,
    now,
  });
  assert.equal(edited.followup.revision, 3);
  assert.equal(edited.followup.action, "review_customer_changes");
  assert.equal(edited.followup.version, changes.followup.version + 1);
  assert.equal(edited.cancel_reminders, true);
  assert.equal(
    reactToCommercialFact(base, "revision_changed", { status: "draft", revision: 3, now })
      .followup.action,
    "prepare_offer",
  );
  assert.throws(() => reactToCommercialFact(base, "revision_changed", draft));
  assert.equal(
    reactToCommercialFact(base, "published", published).followup.action,
    "await_customer_response",
  );
  assert.throws(() => reactToCommercialFact(base, "confirmed", published));
});
test("refusal, withdrawal and expiry stop follow-up without reopening it", () => {
  const cases: [Parameters<typeof reactToCommercialFact>[1], FollowupContext][] = [
    ["rejected", { status: "customer_rejected", revision: 2, now }],
    ["rejected", { status: "merchant_rejected", revision: 2, now }],
    ["withdrawn", { status: "withdrawn", revision: 2, now }],
    ["expired", { ...published, expires_at: "2026-11-15T00:00:00Z" }],
  ];
  for (const [fact, ctx] of cases) {
    const result = reactToCommercialFact(base, fact, ctx);
    assert.equal(result.followup.action, null);
    assert.equal(result.followup.due_at, null);
    assert.equal(result.cancel_reminders, true);
    assert.equal(result.expected_actor, null);
    assert.throws(() =>
      proposeFollowupChange(
        result.followup,
        { expected_version: result.followup.version, action: "prepare_offer" },
        ctx,
      ),
    );
  }
  assert.throws(() => reactToCommercialFact(base, "expired", published));
});
test("no reminder without a due date or notification configuration", () => {
  const input = { expected_version: 3, action: "follow_up_customer", due_at: later };
  assert.equal(
    proposeFollowupChange(base, input, { ...published, reminders_enabled: false }).reminder,
    null,
  );
  assert.equal(
    proposeFollowupChange(
      base,
      { expected_version: 3, action: "follow_up_customer", due_at: null },
      published,
    ).reminder,
    null,
  );
});
test("functions are pure and the store projection exposes only the expected actor", () => {
  const snapshot = structuredClone(base);
  const ctx = structuredClone(published);
  proposeFollowupChange(base, { expected_version: 3, assignee_user_id: "user_9" }, published);
  reactToCommercialFact(base, "customer_message", published);
  assert.deepEqual(base, snapshot);
  assert.deepEqual(published, ctx);
  const view = storeFollowupView(base, published);
  assert.deepEqual(view, { expected_actor: "customer" });
  assert.deepEqual(storeFollowupView(base, { ...published, revision: 3 }), {
    expected_actor: null,
  });
  assert.deepEqual(storeFollowupView({ ...base, action: null }, published), {
    expected_actor: null,
  });
});
