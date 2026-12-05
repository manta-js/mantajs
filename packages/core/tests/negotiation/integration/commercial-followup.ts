import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";
// The helpers the confirm workflow and the create routes really use, from the built plugin.
const { ifUncommitted, readConfirmation, recoverConfirmation, revertAttemptPayments } = require(
  "@mantajs/core/negotiation/lib/confirmation",
);
const { createLinkedProposition } = require("@mantajs/core/negotiation/lib/creation");
// Compensations decide only under the proposition's PostgreSQL financial lease.
const { withPropositionLease } = require("@mantajs/core/negotiation/lib/lease");

// Literal names: the outbox contract, not an internal import.
const FOLLOWUP_CHANGED = "b2b.proposition.followup_changed";
const NOTE_ADDED = "b2b.proposition.note_added";

/** Checks the T5 follow-up persistence against real PostgreSQL: advisory lock, version
 * conflict, one transaction for row + journal + outbox, notes and the transfer gate, then
 * the write preconditions and the confirmation commit that compensations re-read.
 * Nothing is proven until this has run and its receipt is filed. Synthetic data on a local
 * disposable database only, after the T5 migration. Run with `medusa exec` from the demo
 * backend; nothing here is mocked and nothing is sent. */
export default async function ({ container }: any) {
  const dbUrl = new URL(process.env.DATABASE_URL!);
  assert.equal(dbUrl.hostname, "127.0.0.1");
  assert.equal(dbUrl.pathname, "/medusa_proposition_cart_transfer");
  const db = container.resolve(ContainerRegistrationKeys.PG_CONNECTION);
  const svc = container.resolve("b2b_proposition_management");
  const checks: Record<string, unknown> = {};
  const run = Date.now().toString(36);
  const company = `fu_company_${run}`;
  const user = { type: "user", id: "fu_user_1" } as const;
  const customer = { type: "customer", id: "fu_customer" } as const;
  const now = new Date();
  const inDays = (days: number) => new Date(now.getTime() + days * 86_400_000);
  const settle = (promise: Promise<any>) =>
    promise.then(
      (value: any) => ({ value }),
      (error: any) => ({ error }),
    );
  let drafts = 0;
  const create = (data: Record<string, unknown>, actor: any = user, message: any = null) =>
    svc.createPropositionWithFollowup({
      proposition: {
        company_id: company,
        customer_id: "fu_customer",
        draft_order_id: `fu_draft_${run}_${++drafts}`,
        status: "draft",
        origin: "merchant",
        entry_mode: "direct",
        intent: "prepared_order",
        revision: 1,
        history: [],
        ...data,
      },
      actor,
      message,
    });
  const journal = async (id: string, offset = 0, limit = 100) =>
    (await svc.listFollowupJournal({ id, company_id: company, offset, limit }))[0];
  const events = (id: string) =>
    svc.listCommercialEvents(
      { subject_type: "proposition", subject_id: id },
      { order: { created_at: "ASC" } },
    );
  const count = async (sql: string, bindings: unknown[]) =>
    Number((await db.raw(sql, bindings)).rows[0].count);
  const messages = (id: string) =>
    count("select count(*) from b2b_quote_message where quote_id = ? and deleted_at is null", [id]);
  const rowsOf = async (id: string) => ({
    entries: (await journal(id)).length,
    events: (await events(id)).length,
    messages: await messages(id),
  });
  const reload = async (id: string) => (await svc.listPropositions({ id }))[0];
  const publish = (p: any) =>
    svc.applyCommercialFact({
      id: p.id,
      company_id: company,
      update: { status: "published", expires_at: inDays(10) },
      expect: { revision: p.revision, status: "draft" },
      fact: "published",
      actor: user,
    });
  // Same shape as the confirm workflow's finish step.
  const confirmation = (p: any, attempt: string, sessions: string[] = [], requests: string[] = []) => ({
    id: p.id,
    company_id: company,
    update: {
      status: "confirmed",
      order_id: p.draft_order_id,
      payment_code: "synthetic_manual",
      confirmed_by: "fu_customer",
      confirmed_at: new Date(),
      history: [
        ...(p.history ?? []),
        {
          action: "confirmed",
          revision: p.revision,
          actor_id: "fu_customer",
          payment_code: "synthetic_manual",
          attempt,
          sessions,
          requests,
        },
      ],
    },
    expect: { revision: p.revision, status: "published" },
    fact: "confirmed",
    actor: customer,
    payment_due: true,
  });

  // (a) A direct merchant draft gets its first follow-up, one journal row and one outbox
  // row in the creation transaction.
  const direct = await create({});
  assert.equal(direct.follow_up_version, 1);
  assert.equal(direct.follow_up_revision, 1);
  assert.equal(direct.follow_up_action, "prepare_offer");
  assert.equal(direct.follow_up_state, "open");
  const [created] = await journal(direct.id);
  assert.equal(created.kind, "fact");
  assert.equal(created.fact, "created");
  assert.equal(created.actor_type, "user");
  assert.equal(created.actor_id, "fu_user_1");
  assert.equal(created.from_state, null);
  const [firstEvent] = await events(direct.id);
  assert.equal(firstEvent.name, FOLLOWUP_CHANGED);
  assert.equal(firstEvent.dedupe_key, `${FOLLOWUP_CHANGED}:${direct.id}:1`);
  checks.create = { version: 1, action: "prepare_offer", entries: 1, outbox_rows: 1 };

  // (b) Two writers with the same expected version: the advisory lock serializes them,
  // one wins and the other gets 409 follow_up_version_conflict. No partial row.
  const raced = await Promise.all([
    settle(
      svc.changeFollowup({
        id: direct.id,
        company_id: company,
        change: { expected_version: 1, assignee_user_id: "fu_user_2" },
        actor: user,
      }),
    ),
    settle(
      svc.changeFollowup({
        id: direct.id,
        company_id: company,
        change: { expected_version: 1, assignee_user_id: "fu_user_3" },
        actor: user,
      }),
    ),
  ]);
  const won: any[] = raced.filter((r: any) => r.value);
  const lost: any[] = raced.filter((r: any) => r.error);
  assert.equal(won.length, 1);
  assert.equal(lost.length, 1);
  assert.equal(lost[0].error.type, MedusaError.Types.CONFLICT);
  assert.equal(lost[0].error.code, "follow_up_version_conflict");
  assert.equal(won[0].value.follow_up_version, 2);
  assert.equal((await journal(direct.id)).length, 2);
  assert.equal((await events(direct.id)).length, 2);
  checks.concurrency = { winners: 1, loser: lost[0].error.code, entries: 2, outbox_rows: 2 };

  // (c) A due date change bumps the follow-up version only: same revision, same status,
  // no publication, journal with old and new state.
  const due = inDays(3).toISOString();
  const dated = await svc.changeFollowup({
    id: direct.id,
    company_id: company,
    change: { expected_version: 2, due_at: due },
    actor: user,
  });
  assert.equal(dated.follow_up_version, 3);
  assert.equal(dated.revision, 1);
  assert.equal(dated.status, "draft");
  assert.equal(dated.published_snapshot ?? null, null);
  const dueEntry = (await journal(direct.id)).at(-1);
  assert.equal(dueEntry.kind, "change");
  assert.equal(dueEntry.from_state.due_at, null);
  assert.equal(dueEntry.to_state.due_at, new Date(due).toISOString());
  checks.due_date = { version: 3, revision: 1, status: "draft" };

  // (d) Atomicity: a write that passes its preconditions and fails after its message insert
  // (invalid enum on the row update) leaves no message, no journal and no outbox row behind.
  const messagesBefore = await count(
    "select count(*) from b2b_quote_message where quote_id = ?",
    [direct.id],
  );
  const entriesBefore = (await journal(direct.id)).length;
  const eventsBefore = (await events(direct.id)).length;
  const broken: any = await settle(
    svc.applyCommercialFact({
      id: direct.id,
      company_id: company,
      update: { intent: "not_an_intent" },
      expect: { revision: 1 },
      fact: "customer_message",
      actor: customer,
      message: { author_id: "fu_customer", author_type: "customer", text: "Synthetic" },
    }),
  );
  assert.ok(broken.error);
  assert.ok(!String(broken.error.code ?? "").startsWith("commercial_"), "failed after the preconditions");
  assert.equal(
    await count("select count(*) from b2b_quote_message where quote_id = ?", [direct.id]),
    messagesBefore,
  );
  assert.equal((await journal(direct.id)).length, entriesBefore);
  assert.equal((await events(direct.id)).length, eventsBefore);
  checks.atomicity = { message_rolled_back: true, entries: entriesBefore, outbox_rows: eventsBefore };

  // (e) Company scope: another Company reads and writes nothing.
  for (const call of [
    () => svc.listFollowupJournal({ id: direct.id, company_id: "fu_other", offset: 0, limit: 10 }),
    () =>
      svc.changeFollowup({
        id: direct.id,
        company_id: "fu_other",
        change: { expected_version: 3, assignee_user_id: "fu_user_2" },
        actor: user,
      }),
    () =>
      svc.addInternalNote({
        id: direct.id,
        company_id: "fu_other",
        author_user_id: "fu_user_1",
        text: "Synthetic",
      }),
  ]) {
    const result: any = await settle(call());
    assert.ok(
      result.error || (Array.isArray(result.value) && result.value[1] === 0),
      "no cross-Company access",
    );
  }
  checks.company_scope = { refused_or_empty: true };

  // (f) Internal notes: separate table, server author, journal row, outbox row without text,
  // bounded pagination. The follow-up version does not move.
  for (const text of ["First synthetic note", "Second synthetic note"])
    await svc.addInternalNote({
      id: direct.id,
      company_id: company,
      author_user_id: "fu_user_1",
      text,
    });
  const [page1, total] = await svc.listPropositionNotes({
    id: direct.id,
    company_id: company,
    offset: 0,
    limit: 1,
  });
  assert.equal(total, 2);
  assert.equal(page1.length, 1);
  assert.equal(page1[0].author_user_id, "fu_user_1");
  assert.equal(page1[0].text, "First synthetic note");
  const noteEntries = (await journal(direct.id)).filter((e: any) => e.kind === "note");
  assert.equal(noteEntries.length, 2);
  assert.equal(noteEntries[0].version, 3);
  const noteEvents = (await events(direct.id)).filter((e: any) => e.name === NOTE_ADDED);
  assert.equal(noteEvents.length, 2);
  assert.equal(JSON.stringify(noteEvents[0].payload).includes("synthetic note"), false);
  assert.equal((await svc.listPropositions({ id: direct.id }))[0].follow_up_version, 3);
  const [journalPage, journalTotal] = await svc.listFollowupJournal({
    id: direct.id,
    company_id: company,
    offset: 1,
    limit: 2,
  });
  assert.equal(journalPage.length, 2);
  assert.equal(journalTotal, (await journal(direct.id)).length);
  checks.notes = { rows: 2, journal_rows: 2, outbox_rows: 2, text_in_outbox: false };

  // (g) Publication, then a customer message: the merchant reviews it; the revision and
  // the status do not move. A merchant message only adds a journal row.
  const published = await publish(direct);
  assert.equal(published.proposition.follow_up_action, "await_customer_response");
  const asked = await svc.applyCommercialFact({
    id: direct.id,
    company_id: company,
    expect: { revision: 1 },
    fact: "customer_message",
    actor: customer,
    message: { author_id: "fu_customer", author_type: "customer", text: "Synthetic question" },
  });
  assert.equal(asked.proposition.follow_up_action, "review_customer_message");
  assert.equal(asked.proposition.follow_up_due_at, null);
  assert.equal(asked.proposition.status, "published");
  assert.equal(asked.proposition.revision, 1);
  const messageEntry = (await journal(direct.id)).at(-1);
  assert.equal(messageEntry.kind, "message");
  assert.equal(messageEntry.message_id, asked.message_id);
  const versionBefore = asked.proposition.follow_up_version;
  const answered = await svc.applyCommercialFact({
    id: direct.id,
    company_id: company,
    expect: { revision: 1 },
    fact: null,
    actor: user,
    message: { author_id: "fu_user_1", author_type: "merchant", text: "Synthetic answer" },
  });
  assert.equal(answered.proposition.follow_up_version, versionBefore);
  assert.equal(answered.event_ids.length, 0);
  assert.equal(answered.entry_ids.length, 1);
  checks.messages = { customer: "review_customer_message", merchant_version_unchanged: true };

  // (h) Confirmation commit. The response is lost right after the DB commit: the helper used
  // by the finish step and the confirm route re-reads the commit and returns it.
  const beforeConfirm = await reload(direct.id);
  const key = { proposition_id: direct.id, order_id: direct.draft_order_id };
  const dropped = new Error("synthetic response lost after commit");
  const recovered = await recoverConfirmation(
    container,
    { ...key, attempt: "fu_attempt_1" },
    async () => {
      await svc.applyCommercialFact(
        confirmation(beforeConfirm, "fu_attempt_1", ["fu_ps_1"], ["fu_req_1"]),
      );
      throw dropped;
    },
  );
  assert.equal(recovered.status, "confirmed");
  assert.equal(recovered.follow_up_action, "await_payment");
  const commit = await readConfirmation(container, key);
  assert.equal(commit.attempt, "fu_attempt_1");
  assert.deepEqual(commit.sessions, ["fu_ps_1"]);
  const firstConfirmedAt = new Date(recovered.confirmed_at).getTime();
  const committedRows = await rowsOf(direct.id);
  // Another attempt cannot hide behind the commit.
  const otherAttempt: any = await settle(
    recoverConfirmation(container, { ...key, attempt: "fu_attempt_2" }, async () => {
      throw dropped;
    }),
  );
  assert.equal(otherAttempt.error, dropped);

  // Replay of the same attempt: no write, first confirmation date kept. A second attempt on
  // the confirmed row is refused under the lock.
  const replay = await svc.applyCommercialFact(
    confirmation(beforeConfirm, "fu_attempt_1", ["fu_ps_1"], ["fu_req_1"]),
  );
  assert.equal(replay.replayed, true);
  assert.equal(replay.event_ids.length, 0);
  assert.equal(replay.entry_ids.length, 0);
  assert.equal(new Date(replay.proposition.confirmed_at).getTime(), firstConfirmedAt);
  const second: any = await settle(
    svc.applyCommercialFact(confirmation(beforeConfirm, "fu_attempt_2", ["fu_ps_2"], ["fu_req_2"])),
  );
  assert.equal(second.error?.code, "confirmation_conflict");
  assert.deepEqual(await rowsOf(direct.id), committedRows);

  // A newer follow-up change and note land after the commit; late compensations of the
  // committed attempt then re-read the commit and write nothing. Fake PSP ids: any call to
  // Payment would throw NOT_FOUND, so resolving proves the abstention.
  const moved = await svc.changeFollowup({
    id: direct.id,
    company_id: company,
    change: { expected_version: recovered.follow_up_version, assignee_user_id: "fu_user_2" },
    actor: user,
  });
  await svc.addInternalNote({
    id: direct.id,
    company_id: company,
    author_user_id: "fu_user_1",
    text: "Synthetic note after confirmation",
  });
  const afterChange = await rowsOf(direct.id);
  let compensated = 0;
  await withPropositionLease(container, direct.id, async () => {
    await ifUncommitted(container, key, async () => void compensated++);
    await revertAttemptPayments(container, {
      ...key,
      attempt: "fu_attempt_1",
      payments: [{ session: { id: "fu_ps_1" }, request: { id: "fu_req_1" } }],
    });
    // A concurrent attempt that only shares the committed session leaves it alone too.
    await revertAttemptPayments(container, {
      ...key,
      attempt: "fu_attempt_2",
      payments: [{ session: { id: "fu_ps_1" }, request: { id: "fu_req_1" } }],
    });
  });
  assert.equal(compensated, 0);
  // Outside the lease, a compensation refuses before reading or acting.
  await assert.rejects(
    ifUncommitted(container, key, async () => void compensated++),
    { code: "proposition_lease_required" },
  );
  const kept = await reload(direct.id);
  assert.equal(kept.status, "confirmed");
  assert.equal(kept.follow_up_version, moved.follow_up_version);
  assert.equal(kept.assignee_user_id, "fu_user_2");
  assert.equal(new Date(kept.confirmed_at).getTime(), firstConfirmedAt);
  assert.deepEqual(await rowsOf(direct.id), afterChange);
  assert.equal(
    (await svc.listPropositionNotes({ id: direct.id, company_id: company, offset: 0, limit: 10 }))[1],
    3,
  );
  checks.confirmation_commit = {
    lost_response_recovered: true,
    replay_writes: 0,
    second_attempt: second.error.code,
    late_compensation_writes: 0,
    follow_up_version_kept: kept.follow_up_version,
  };

  // (i) Expiry is recorded once, by the first write that observes it, and closes the action.
  const expiring = await create({ status: "published", expires_at: inDays(2) });
  assert.equal(expiring.follow_up_action, "await_customer_response");
  const later = inDays(3);
  const expired = await svc.recordFollowupExpiry({
    id: expiring.id,
    company_id: company,
    now: later,
  });
  assert.equal(new Date(expired.follow_up_expired_at).getTime(), later.getTime());
  assert.equal(expired.follow_up_action, null);
  assert.equal(expired.status, "published");
  await svc.recordFollowupExpiry({ id: expiring.id, company_id: company, now: inDays(4) });
  const expiryEntries = (await journal(expiring.id)).filter((e: any) => e.kind === "expiry");
  assert.equal(expiryEntries.length, 1);
  assert.equal(expiryEntries[0].actor_type, "system");
  checks.expiry = { recorded_once: true, action: null };

  // (j) A customer message after confirmation opens a merchant review; the status stays.
  const done = await create({ status: "draft" });
  await publish(done);
  const closed = await svc.applyCommercialFact({
    ...confirmation(await reload(done.id), "fu_attempt_done"),
    payment_due: false,
  });
  assert.equal(closed.proposition.follow_up_state, "closed");
  const after = await svc.applyCommercialFact({
    id: done.id,
    company_id: company,
    expect: { revision: 1 },
    fact: "customer_message",
    actor: customer,
    message: { author_id: "fu_customer", author_type: "customer", text: "Synthetic after" },
  });
  assert.equal(after.proposition.status, "confirmed");
  assert.equal(after.proposition.follow_up_action, "review_customer_message");
  assert.equal(after.proposition.follow_up_state, "open");
  checks.after_closure = { status: "confirmed", action: "review_customer_message" };

  // (k) An unfinished transfer has no business action: facts write only the commercial
  // update, manual changes are refused with transfer_incomplete.
  const claim = await svc.claimCartTransfer({
    company_id: company,
    source_cart_id: `fu_cart_${run}`,
    actor_type: "customer",
    actor_id: "fu_customer",
    customer_id: "fu_customer",
    intent: "quote",
    idempotency_key: `fu-key-${run}-aaaaaaaa`,
    request_hash: `fu-hash-${run}`,
    cart_fingerprint: "0".repeat(64),
    snapshot: {},
  });
  const [pending] = await svc.createPropositions([
    {
      company_id: company,
      customer_id: "fu_customer",
      draft_order_id: `fu_draft_${run}_transfer`,
      status: "requested",
      origin: "customer",
      entry_mode: "transfer",
      intent: "quote",
      transfer_id: claim.transfer.id,
      revision: 1,
      history: [],
      follow_up_revision: 1,
    },
  ]);
  const gated = await svc.applyCommercialFact({
    id: pending.id,
    company_id: company,
    expect: { revision: 1 },
    fact: "customer_message",
    actor: customer,
    message: { author_id: "fu_customer", author_type: "customer", text: "Synthetic gated" },
  });
  assert.equal(gated.entry_ids.length, 0);
  assert.equal(gated.event_ids.length, 0);
  assert.equal(gated.proposition.follow_up_action, null);
  const refused: any = await settle(
    svc.changeFollowup({
      id: pending.id,
      company_id: company,
      change: { expected_version: 1, assignee_user_id: "fu_user_2" },
      actor: user,
    }),
  );
  assert.equal(refused.error?.code, "transfer_incomplete");
  checks.transfer_gate = { entries: 0, outbox_rows: 0, change: refused.error.code };

  // (l) R1: a confirmation that checked a published row lands after a withdrawal. Refused
  // under the lock, nothing written; no commit, so the compensations still run in full.
  const r1 = await create({});
  await publish(r1);
  const seenPublished = await reload(r1.id);
  await svc.applyCommercialFact({
    id: r1.id,
    company_id: company,
    update: { status: "withdrawn" },
    expect: { revision: 1, status: "published" },
    fact: "withdrawn",
    actor: user,
  });
  const withdrawnRows = await rowsOf(r1.id);
  const lateConfirm: any = await settle(
    svc.applyCommercialFact(confirmation(seenPublished, "fu_attempt_r1")),
  );
  assert.equal(lateConfirm.error?.code, "commercial_revision_conflict");
  // Same revision without the status: the transition table refuses it at the write point.
  const lateTransition: any = await settle(
    svc.applyCommercialFact({
      ...confirmation(seenPublished, "fu_attempt_r1"),
      expect: { revision: 1 },
    }),
  );
  assert.equal(lateTransition.error?.code, "commercial_transition_refused");
  assert.deepEqual(await rowsOf(r1.id), withdrawnRows);
  const r1Row = await reload(r1.id);
  assert.equal(r1Row.status, "withdrawn");
  assert.equal(r1Row.confirmed_at ?? null, null);
  const r1Key = { proposition_id: r1.id, order_id: r1.draft_order_id };
  assert.equal(await readConfirmation(container, r1Key), null);
  let r1Compensated = 0;
  await withPropositionLease(container, r1.id, () =>
    ifUncommitted(container, r1Key, async () => void r1Compensated++),
  );
  assert.equal(r1Compensated, 1);
  checks.withdrawn_then_confirm = {
    refused: lateConfirm.error.code,
    without_status: lateTransition.error.code,
    writes: 0,
    compensation_before_commit: "runs",
  };

  // (m) A publication or a message checked at revision 1 lands after an edit to revision 2.
  const stale = await create({});
  await svc.applyCommercialFact({
    id: stale.id,
    company_id: company,
    update: { status: "draft", revision: 2 },
    expect: { revision: 1, status: "draft" },
    fact: "revision_changed",
    actor: user,
  });
  const staleRows = await rowsOf(stale.id);
  const stalePublish: any = await settle(publish(stale));
  assert.equal(stalePublish.error?.code, "commercial_revision_conflict");
  const staleMessage: any = await settle(
    svc.applyCommercialFact({
      id: stale.id,
      company_id: company,
      expect: { revision: 1 },
      fact: "customer_message",
      actor: customer,
      message: { author_id: "fu_customer", author_type: "customer", text: "Synthetic stale" },
    }),
  );
  assert.equal(staleMessage.error?.code, "commercial_revision_conflict");
  assert.deepEqual(await rowsOf(stale.id), staleRows);
  const fresh = await reload(stale.id);
  assert.equal(fresh.revision, 2);
  assert.equal(fresh.status, "draft");
  assert.equal(fresh.published_snapshot ?? null, null);
  // The legitimate path at the current revision still works, and a message keeps it.
  const republished = await publish(fresh);
  assert.equal(republished.proposition.status, "published");
  const current = await svc.applyCommercialFact({
    id: stale.id,
    company_id: company,
    expect: { revision: 2 },
    fact: "customer_message",
    actor: customer,
    message: { author_id: "fu_customer", author_type: "customer", text: "Synthetic current" },
  });
  const [stored] = (
    await db.raw("select revision from b2b_quote_message where id = ?", [current.message_id])
  ).rows;
  assert.equal(Number(stored.revision), 2);
  checks.stale_writes = {
    publish: stalePublish.error.code,
    message: staleMessage.error.code,
    current_publish: "published",
    message_revision: 2,
  };

  // (n) The outbox row of the next follow-up version already exists: the write reuses it,
  // keeps its payload and does not report it as created by this call.
  const present = await create({});
  const presentRow = await reload(present.id);
  const nextKey = `${FOLLOWUP_CHANGED}:${present.id}:${presentRow.follow_up_version + 1}`;
  const [preexisting] = await svc.createCommercialEvents([
    {
      name: FOLLOWUP_CHANGED,
      company_id: company,
      subject_type: "proposition",
      subject_id: present.id,
      dedupe_key: nextKey,
      payload: { synthetic: true },
    },
  ]);
  const withPresent = await publish(presentRow);
  assert.equal(withPresent.proposition.follow_up_version, presentRow.follow_up_version + 1);
  assert.equal(withPresent.event_ids.includes(preexisting.id), false);
  const sameKey = await svc.listCommercialEvents({ dedupe_key: nextKey });
  assert.equal(sameKey.length, 1);
  assert.equal(sameKey[0].id, preexisting.id);
  assert.deepEqual(sameKey[0].payload, { synthetic: true });
  checks.event_already_present = { reported_as_created: false, payload_kept: true };

  // (o) discardProposition removes only a creation nobody worked on.
  const noted = await create({});
  await svc.addInternalNote({
    id: noted.id,
    company_id: company,
    author_user_id: "fu_user_2",
    text: "Synthetic note on a fresh draft",
  });
  for (const keep of [direct, done, noted, stale]) {
    const before = await rowsOf(keep.id);
    const kept: any = await settle(svc.discardProposition(keep.id));
    assert.equal(kept.error?.code, "proposition_not_discardable");
    assert.ok(await reload(keep.id));
    assert.deepEqual(await rowsOf(keep.id), before);
  }
  const untouched = await create({});
  await svc.discardProposition(untouched.id);
  assert.equal(await reload(untouched.id), undefined);
  assert.deepEqual(await rowsOf(untouched.id), { entries: 0, events: 0, messages: 0 });
  checks.discard = { confirmed_noted_or_edited: "proposition_not_discardable", fresh: "removed" };

  // (p) Creation is reconciled by draft_order_id: a linked proposition survives a failure
  // after its commit, its draft is kept; only a confirmed absence lets the draft go.
  let draftsDiscarded = 0;
  const linkedDraft = `fu_draft_${run}_linked`;
  const linked = await createLinkedProposition(
    container,
    linkedDraft,
    async () => {
      await create({ draft_order_id: linkedDraft });
      throw new Error("synthetic failure after the creation commit");
    },
    async () => void draftsDiscarded++,
  );
  assert.equal(linked.draft_order_id, linkedDraft);
  assert.ok(await reload(linked.id));
  assert.equal(draftsDiscarded, 0);
  const failure = new Error("synthetic failure before the creation commit");
  const none: any = await settle(
    createLinkedProposition(
      container,
      `fu_draft_${run}_none`,
      async () => {
        throw failure;
      },
      async () => void draftsDiscarded++,
    ),
  );
  assert.equal(none.error, failure);
  assert.equal(draftsDiscarded, 1);
  checks.creation = { linked_kept: true, unlinked_draft_discarded: true };

  if (process.env.COMMERCIAL_FOLLOWUP_RECEIPT)
    writeFileSync(
      process.env.COMMERCIAL_FOLLOWUP_RECEIPT,
      JSON.stringify(
        {
          kind: "Commercial follow-up persistence, PostgreSQL advisory locks; one Medusa process",
          source_sha: process.env.SOURCE_SHA ?? null,
          checks,
        },
        null,
        2,
      ),
    );
}
