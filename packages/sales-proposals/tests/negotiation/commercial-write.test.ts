import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assertCommercialWrite,
  confirmationCommit,
  confirmedReplay,
  discardable,
} from "../../src/negotiation/lib/commercial-write.ts";
import {
  attemptPayments,
  ifUncommitted,
  recoverConfirmation,
  revertAttemptPayments,
} from "../../src/negotiation/lib/confirmation.ts";
import { createLinkedProposition } from "../../src/negotiation/lib/creation.ts";
import { withPropositionLease } from "../../src/negotiation/lib/lease.ts";
import { fakePg } from "./fake-pg.ts";

const row = (data: Record<string, unknown> = {}) => ({
  id: "bprop_1",
  status: "published",
  revision: 2,
  order_id: null,
  history: [],
  follow_up_version: 1,
  ...data,
});
const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (error: any) {
    return error.code;
  }
  return null;
};
const confirmedHistory = (attempt: string, sessions = ["ps_a"], requests = ["req_a"]) => [
  { action: "published", revision: 2 },
  { action: "confirmed", revision: 2, attempt, sessions, requests },
];
// Payment and locking must stay untouched when a compensation abstains.
const scope = (rows: any[] | Error, pg = fakePg()) => ({
  resolve: (key: string) => {
    if (key === "b2b_proposition_management")
      return {
        listPropositionPlacementAttempts: async () => [], listPropositions: async () => {
          if (rows instanceof Error) throw rows;
          return rows;
        },
      };
    if ((key === "__pg_connection__" || key === "b2b_proposition_financial_connection")) return pg;
    throw new Error(`unexpected resolve ${key}`);
  },
  hasRegistration: () => false,
});

test("a withdrawn proposition refuses a late confirmation", () => {
  assert.equal(
    code(() =>
      assertCommercialWrite(
        row({ status: "withdrawn" }),
        { status: "confirmed", order_id: "order_1" },
        { revision: 2, status: "published" },
        false,
      ),
    ),
    "commercial_revision_conflict",
  );
  // Even without an expected status, the transition itself is refused.
  assert.equal(
    code(() =>
      assertCommercialWrite(
        row({ status: "withdrawn" }),
        { status: "confirmed" },
        { revision: 2 },
        false,
      ),
    ),
    "commercial_transition_refused",
  );
});

test("a publication prepared at an older revision is refused", () => {
  assert.equal(
    code(() =>
      assertCommercialWrite(
        row({ status: "draft", revision: 3 }),
        { status: "published", published_snapshot: {} },
        { revision: 2, status: "draft" },
        false,
      ),
    ),
    "commercial_revision_conflict",
  );
  assert.equal(
    code(() =>
      assertCommercialWrite(row({ status: "draft" }), { status: "published" }, undefined, false),
    ),
    "commercial_revision_conflict",
  );
});

test("legitimate transitions pass and an edit moves the revision by one", () => {
  const ok: [string, Record<string, unknown>][] = [
    ["draft", { status: "published" }],
    ["published", { status: "confirmed" }],
    ["published", { status: "changes_requested" }],
    ["changes_requested", { status: "draft", revision: 3 }],
    ["requested", { status: "merchant_rejected" }],
    ["published", { status: "withdrawn" }],
  ];
  for (const [status, update] of ok)
    assert.equal(
      code(() => assertCommercialWrite(row({ status }), update, { revision: 2, status }, false)),
      null,
      `${status} -> ${update.status}`,
    );
  assert.equal(
    code(() =>
      assertCommercialWrite(row({ status: "draft" }), { status: "draft", revision: 4 }, { revision: 2 }, false),
    ),
    "commercial_revision_conflict",
  );
});

test("a message keeps its author's revision; follow-up only writes need nothing", () => {
  assert.equal(code(() => assertCommercialWrite(row(), {}, { revision: 1 }, true)), "commercial_revision_conflict");
  assert.equal(code(() => assertCommercialWrite(row(), {}, undefined, true)), "commercial_revision_conflict");
  assert.equal(code(() => assertCommercialWrite(row(), {}, { revision: 2 }, true)), null);
  assert.equal(code(() => assertCommercialWrite(row(), {}, undefined, false)), null);
});

test("a confirmed replay of the same attempt writes nothing; another attempt conflicts", () => {
  const committed = row({
    status: "confirmed",
    order_id: "order_1",
    confirmed_by: "cus_1",
    payment_code: "card",
    history: confirmedHistory("att_1"),
  });
  const update = (attempt: string) => ({
    status: "confirmed",
    order_id: "order_1",
    confirmed_by: "cus_1",
    payment_code: "card",
    history: confirmedHistory(attempt),
  });
  assert.equal(confirmedReplay(committed, update("att_1"), { revision: 2, status: "published" }), true);
  assert.equal(
    code(() => confirmedReplay(committed, update("att_2"), { revision: 2, status: "published" })),
    "confirmation_conflict",
  );
  assert.equal(confirmedReplay(row(), update("att_1"), { revision: 2, status: "published" }), false);
  assert.equal(confirmedReplay(committed, { status: "withdrawn" }, { revision: 2 }), false);
});

test("the confirmation commit names its attempt, sessions and requests", () => {
  const committed = row({ status: "confirmed", order_id: "order_1", history: confirmedHistory("att_1") });
  assert.deepEqual(confirmationCommit(committed, "order_1"), {
    attempt: "att_1",
    sessions: ["ps_a"],
    requests: ["req_a"],
  });
  assert.equal(confirmationCommit(committed, "order_2"), null);
  assert.equal(confirmationCommit(row(), "order_1"), null);
});

test("a failed attempt reverts only what is not the committed confirmation's", () => {
  const payments = [
    { session: { id: "ps_a" }, request: { id: "req_a" } },
    { session: { id: "ps_b" }, request: { id: "req_b" } },
  ];
  const input = { attempt: "att_2", payments };
  assert.deepEqual(attemptPayments(input, null), payments);
  assert.deepEqual(
    attemptPayments(input, { attempt: "att_1", sessions: ["ps_a"], requests: ["req_a"] }),
    [payments[1]],
  );
  assert.deepEqual(
    attemptPayments({ ...input, attempt: "att_1" }, { attempt: "att_1", sessions: ["ps_a"], requests: ["req_a"] }),
    [],
  );
  // A commit that recorded no sessions protects every payment of the order.
  assert.deepEqual(attemptPayments(input, { attempt: null, sessions: null, requests: null }), []);
});

test("compensations abstain on a matching commit and defer when it cannot be read", async () => {
  const committed = row({ status: "confirmed", order_id: "order_1", history: confirmedHistory("att_1") });
  const key = { proposition_id: "bprop_1", order_id: "order_1" };
  const input = {
    ...key,
    attempt: "att_1",
    payments: [{ session: { id: "ps_a" }, request: { id: "req_a" } }],
  };
  const leased = <T>(s: any, job: () => Promise<T>) =>
    withPropositionLease(s, key.proposition_id, job);
  // The fake scope throws on Payment or Locking: abstaining touches neither.
  const c = scope([committed]);
  await leased(c, () => revertAttemptPayments(c as any, input));
  let ran = 0;
  await leased(c, () => ifUncommitted(c as any, key, async () => void ran++));
  assert.equal(ran, 0);
  const open = scope([row()]);
  await leased(open, () => ifUncommitted(open as any, key, async () => void ran++));
  assert.equal(ran, 1);
  const down = new Error("database unavailable");
  const d = scope(down);
  await assert.rejects(leased(d, () => ifUncommitted(d as any, key, async () => void ran++)), down);
  await assert.rejects(leased(d, () => revertAttemptPayments(d as any, input)), down);
  assert.equal(ran, 1);
});

test("a compensation outside the financial lease decides nothing", async () => {
  const key = { proposition_id: "bprop_1", order_id: "order_1" };
  let ran = 0;
  await assert.rejects(
    ifUncommitted(scope([row()]) as any, key, async () => void ran++),
    { code: "proposition_lease_required" },
  );
  await assert.rejects(revertAttemptPayments(scope([row()]) as any, key), {
    code: "proposition_lease_required",
  });
  assert.equal(ran, 0);
});

test("a lost response after the commit returns the committed confirmation", async () => {
  const committed = row({ status: "confirmed", order_id: "order_1", history: confirmedHistory("att_1") });
  const key = { proposition_id: "bprop_1", order_id: "order_1", attempt: "att_1" };
  const lost = new Error("response lost");
  const recovered: any = await recoverConfirmation(scope([committed]) as any, key, async () => {
    throw lost;
  });
  assert.equal(recovered.id, "bprop_1");
  await assert.rejects(
    recoverConfirmation(scope([committed]) as any, { ...key, attempt: "att_2" }, async () => {
      throw lost;
    }),
    lost,
  );
  await assert.rejects(
    recoverConfirmation(scope(new Error("down")) as any, key, async () => {
      throw lost;
    }),
    lost,
  );
});

test("an ambiguous creation keeps a linked proposition and never deletes blindly", async () => {
  const failed = new Error("response lost");
  let discarded = 0;
  const discard = async () => void discarded++;
  const linked: any = await createLinkedProposition(scope([row()]) as any, "draft_1", async () => {
    throw failed;
  }, discard);
  assert.equal(linked.id, "bprop_1");
  assert.equal(discarded, 0);
  await assert.rejects(
    createLinkedProposition(scope(new Error("down")) as any, "draft_1", async () => {
      throw failed;
    }, discard),
    failed,
  );
  assert.equal(discarded, 0);
  await assert.rejects(
    createLinkedProposition(scope([]) as any, "draft_1", async () => {
      throw failed;
    }, discard),
    failed,
  );
  assert.equal(discarded, 1);
});

test("only a pristine creation is discardable", () => {
  const fresh = row({ status: "draft", revision: 1, history: [{ action: "created", actor_id: "user_1" }] });
  const none = { notes: 0, entries: 1, events: 1, messages: [] as { author_id: string }[] };
  assert.equal(discardable(fresh, none), true);
  assert.equal(discardable(fresh, { ...none, messages: [{ author_id: "user_1" }] }), true);
  assert.equal(discardable({ ...fresh, status: "confirmed" }, none), false);
  assert.equal(discardable({ ...fresh, order_id: "order_1" }, none), false);
  assert.equal(discardable({ ...fresh, revision: 2 }, none), false);
  assert.equal(discardable({ ...fresh, follow_up_version: 2 }, none), false);
  assert.equal(discardable(fresh, { ...none, notes: 1 }), false);
  assert.equal(discardable(fresh, { ...none, entries: 2 }), false);
  assert.equal(discardable(fresh, { ...none, messages: [{ author_id: "cus_1" }] }), false);
});
