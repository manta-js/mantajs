import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assertPropositionLease,
  holdsPropositionLease,
  withPropositionLease,
} from "../../src/negotiation/lib/lease.ts";
import { ifUncommitted } from "../../src/negotiation/lib/confirmation.ts";
import { fakePg } from "./fake-pg.ts";

const scope = (pg = fakePg(), rows: any[] = []) => ({
  pg,
  resolve: (key: string) => {
    if ((key === "__pg_connection__" || key === "b2b_proposition_financial_connection")) return pg;
    if (key === "b2b_proposition_management")
      return { listPropositions: async () => rows };
    throw new Error(`unexpected resolve ${key}`);
  },
});
const KEY = "b2b-proposition-financial:bprop_1";

test("the lease is reentrant inside its own async context", async () => {
  const s = scope();
  const value = await withPropositionLease(s as any, "bprop_1", async () => {
    await assertPropositionLease("bprop_1");
    return withPropositionLease(s as any, "bprop_1", async () => {
      await assertPropositionLease("bprop_1");
      return holdsPropositionLease("bprop_1");
    });
  });
  assert.equal(value, true);
  assert.equal(s.pg.transactions, 1);
  assert.equal(s.pg.held(KEY), false);
});

test("a concurrent attempt fails at once with proposition_busy", async () => {
  const s = scope();
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  let entered!: () => void;
  const inside = new Promise<void>((r) => (entered = r));
  const first = withPropositionLease(s as any, "bprop_1", async () => {
    entered();
    await gate;
    return "first";
  });
  await inside;
  let ran = false;
  await assert.rejects(
    withPropositionLease(s as any, "bprop_1", async () => void (ran = true)),
    { code: "proposition_busy" },
  );
  assert.equal(ran, false);
  // Another proposition is not blocked.
  assert.equal(await withPropositionLease(s as any, "bprop_2", async () => "other"), "other");
  release();
  assert.equal(await first, "first");
});

test("the lease is released after an error", async () => {
  const s = scope();
  const boom = new Error("boom");
  await assert.rejects(
    withPropositionLease(s as any, "bprop_1", async () => {
      throw boom;
    }),
    boom,
  );
  assert.equal(s.pg.held(KEY), false);
  assert.equal(await withPropositionLease(s as any, "bprop_1", async () => "again"), "again");
});

test("a continuation detached from the callback cannot reuse the released lease", async () => {
  const s = scope();
  let later!: () => Promise<void>;
  await withPropositionLease(s as any, "bprop_1", async () => {
    later = () => assertPropositionLease("bprop_1");
  });
  await assert.rejects(later(), { code: "proposition_lease_required" });
  let detached!: Promise<boolean>;
  await withPropositionLease(s as any, "bprop_1", async () => {
    detached = new Promise((r) => setTimeout(() => r(holdsPropositionLease("bprop_1")), 5));
  });
  assert.equal(await detached, false);
});

test("a lost connection stops compensations instead of deciding blindly", async () => {
  const s = scope();
  let ran = 0;
  await assert.rejects(
    withPropositionLease(s as any, "bprop_1", async () => {
      s.pg.lose();
      await ifUncommitted(s as any, { proposition_id: "bprop_1", order_id: "order_1" }, async () => void ran++);
    }),
    { code: "proposition_lease_lost" },
  );
  assert.equal(ran, 0);
});

test("a failed lease commit after the job keeps the job's result", async () => {
  const s = scope();
  s.pg.failCommit = true;
  assert.equal(await withPropositionLease(s as any, "bprop_1", async () => "done"), "done");
  assert.equal(s.pg.held(KEY), false);
});

test("nested distinct resource keys reuse the same transaction until the outer lease ends", async () => {
 const s = scope();
 await withPropositionLease(s as any, "draft:order", async () => {
  await withPropositionLease(s as any, "proposition", async () => {
   await assertPropositionLease("draft:order"); await assertPropositionLease("proposition"); assert.equal(s.pg.transactions, 1);
  });
  assert.equal(holdsPropositionLease("proposition"), false); assert.equal(s.pg.held("b2b-proposition-financial:proposition"), true);
 });
 assert.equal(s.pg.held("b2b-proposition-financial:proposition"), false); assert.equal(s.pg.held("b2b-proposition-financial:draft:order"), false);
});
