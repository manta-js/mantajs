import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { asValue } from "@medusajs/framework/awilix";
import { createMedusaContainer, MathBN, Modules } from "@medusajs/framework/utils";
import { confirmReturnReceiveWorkflow } from "@medusajs/medusa/core-flows";
import { POST as editReceiptItem } from "../src/api/admin/b2b/returns/[id]/receive-items/[action_id]/route";
import {
  companyReturnLockKey,
  withCompanyReturnLock,
  withCompanyReturnParentLock,
} from "../src/lib/company-return-lock";
import {
  b2bConfirmReturnReceiveWorkflow,
  planCumulativeReturnReceipt,
  type ReceiptChange,
  type ReceiptReturn,
} from "../src/workflows/company-confirm-return-receive";

const copy = <T>(value: T): T => structuredClone(value);
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}
function projections(received = 1, quantity = 2, damaged = 0) {
  const orderReturn: ReceiptReturn = {
    id: "ret", order_id: "order", status: received ? "partially_received" : "requested",
    items: [{ id: "retitem", item_id: "line", quantity, received_quantity: received, damaged_quantity: damaged }],
  };
  const change: ReceiptChange = {
    id: "change", order_id: "order", return_id: "ret", change_type: "return_receive", status: "pending",
    actions: [{ action: "RECEIVE_RETURN_ITEM", reference: "return", reference_id: "ret", details: { reference_id: "line", quantity: 1 } }],
  };
  return { orderReturn, change };
}

test("second receipt adds to the persisted quantity, with immutable input projections", () => {
  const f = projections();
  const before = copy(f);
  const plan = planCumulativeReturnReceipt(f.orderReturn, f.change);
  assert.deepEqual(plan.items, [{ id: "retitem", received_quantity: "2", damaged_quantity: "0" }]);
  assert.equal(plan.status, "received");
  assert.deepEqual(f, before);
});

test("normal and damaged actions accumulate; damaged units are part of received, not extra units", () => {
  const f = projections(2, 5, 1);
  f.change.actions!.push({ action: "RECEIVE_DAMAGED_RETURN_ITEM", reference: "return", reference_id: "ret", details: { reference_id: "line", quantity: 2 } });
  const plan = planCumulativeReturnReceipt(f.orderReturn, f.change);
  assert.deepEqual(plan.items, [{ id: "retitem", received_quantity: "5", damaged_quantity: "3" }]);
  assert.equal(plan.status, "received");
});

test("an all-damaged receipt accepts zero restocked units and preserves previous totals", () => {
  const f = projections(1, 3);
  f.change.actions![0].details!.quantity = 0;
  f.change.actions!.push({ action: "RECEIVE_DAMAGED_RETURN_ITEM", reference: "return", reference_id: "ret", details: { reference_id: "line", quantity: 2 } });
  const plan = planCumulativeReturnReceipt(f.orderReturn, f.change);
  assert.deepEqual(plan.items, [{ id: "retitem", received_quantity: "3", damaged_quantity: "2" }]);
  assert.equal(plan.status, "received");
});

test("an all-damaged receipt also works after the form removes the zero normal action", () => {
  const f = projections(1, 2);
  f.change.actions![0].action = "RECEIVE_DAMAGED_RETURN_ITEM";
  const plan = planCumulativeReturnReceipt(f.orderReturn, f.change);
  assert.deepEqual(plan.items, [{ id: "retitem", received_quantity: "2", damaged_quantity: "1" }]);
  assert.equal(plan.status, "received");
});

test("an unchanged zero-action item keeps its cumulative received and damaged values when another item is received", () => {
  const f = projections(1, 2, 1);
  f.change.actions![0].details!.quantity = 0;
  f.orderReturn.items.push({ id: "second", item_id: "second-line", quantity: 1, received_quantity: 0 });
  f.change.actions!.push({ action: "RECEIVE_RETURN_ITEM", reference: "return", reference_id: "ret", details: { reference_id: "second-line", quantity: 1 } });
  const plan = planCumulativeReturnReceipt(f.orderReturn, f.change);
  assert.deepEqual(plan.items, [
    { id: "retitem", received_quantity: "1", damaged_quantity: "1" },
    { id: "second", received_quantity: "1", damaged_quantity: "0" },
  ]);
  assert.equal(plan.status, "partially_received");
});

test("zero-only normal and damaged actions cannot confirm an empty new receipt", () => {
  const f = projections();
  f.change.actions![0].details!.quantity = 0;
  f.change.actions!.push({ action: "RECEIVE_DAMAGED_RETURN_ITEM", reference: "return", reference_id: "ret", details: { reference_id: "line", quantity: 0 } });
  assert.throws(() => planCumulativeReturnReceipt(f.orderReturn, f.change), /At least one positive/);
});

test("completion accounts for untouched items and exact fractional quantities", () => {
  const f = projections(0, 3);
  f.orderReturn.items[0].quantity = "0.3";
  f.orderReturn.items[0].received_quantity = "0.1";
  f.change.actions![0].details!.quantity = "0.2";
  f.orderReturn.items.push({ id: "other", item_id: "other-line", quantity: 1, received_quantity: 0 });
  const plan = planCumulativeReturnReceipt(f.orderReturn, f.change);
  assert.equal(plan.items[0].received_quantity, "0.3");
  assert.equal(plan.status, "partially_received");
});

for (const [label, alter] of [
  ["over receipt", (f: ReturnType<typeof projections>) => { f.change.actions![0].details!.quantity = 2; }],
  ["zero", (f: ReturnType<typeof projections>) => { f.change.actions![0].details!.quantity = 0; }],
  ["negative", (f: ReturnType<typeof projections>) => { f.change.actions![0].details!.quantity = -1; }],
  ["nonfinite", (f: ReturnType<typeof projections>) => { f.change.actions![0].details!.quantity = "Infinity"; }],
  ["other return", (f: ReturnType<typeof projections>) => { f.change.return_id = "other"; }],
  ["other action return", (f: ReturnType<typeof projections>) => { f.change.actions![0].reference_id = "other"; }],
  ["other order", (f: ReturnType<typeof projections>) => { f.change.order_id = "other"; }],
  ["other item", (f: ReturnType<typeof projections>) => { f.change.actions![0].details!.reference_id = "other"; }],
  ["confirmed change", (f: ReturnType<typeof projections>) => { f.change.status = "confirmed"; }],
  ["wrong change type", (f: ReturnType<typeof projections>) => { f.change.change_type = "return_request"; }],
  ["canceled return", (f: ReturnType<typeof projections>) => { f.orderReturn.canceled_at = new Date(); }],
  ["fully received return", (f: ReturnType<typeof projections>) => { f.orderReturn.status = "received"; }],
  ["damaged exceeds received", (f: ReturnType<typeof projections>) => { f.orderReturn.items[0].damaged_quantity = 2; }],
  ["empty receipt", (f: ReturnType<typeof projections>) => { f.change.actions = []; }],
] as const) {
  test(`invalid ${label} is refused before native effects`, () => {
    const f = projections();
    alter(f);
    assert.throws(() => planCumulativeReturnReceipt(f.orderReturn, f.change));
  });
}

/** Real public Medusa SDK/workflow and native compensating steps; service/query
 * adapters below are in-memory test doubles, not a DB/backend qualification.
 * Business event grouping is exercised; native module CRUD decorators are not. */
function fixture({ failStatus = false, failPreview = false, pauseActionRead = false } = {}) {
  const { orderReturn: ret, change } = projections();
  Object.assign(ret, { location_id: "location" });
  Object.assign(ret.items[0], { item: { variant_id: "variant", variant: {
    id: "variant", manage_inventory: true, inventory_items: [{ variant_id: "variant", required_quantity: 1,
      inventory_item_id: "inventory", inventory: { location_levels: [{ location_id: "location" }] } }],
  } } });
  Object.assign(change.actions![0], { id: "action" });
  const state = { ret: ret as any, change: change as any, received: 1, stocked: 11, parentReturnId: "ret" as string | null };
  const before = copy(state);
  const calls: string[] = [];
  const pending = new Map<string, any[]>();
  const released: any[] = [];
  const releaseStates: any[] = [];
  const locks = new Map<string, { ownerId?: string | null }>();
  const acquisitions: { key: string; ownerId?: string | null; expire?: number }[] = [];
  const releases: { key: string; ownerId?: string | null; released: boolean }[] = [];
  const queued = new Map<string, (() => void)[]>();
  const container = createMedusaContainer();
  const actionRead = deferred();
  const resumeActionRead = deferred();
  const editQueued = deferred();
  let pausedActionRead = false;
  let previews = 0;
  const order = {
    retrieveReturn: async () => { calls.push("snapshot"); return copy(state.ret); },
    listOrderChanges: async () => ["pending", "requested"].includes(state.change.status) ? [copy(state.change)] : [],
    listReturns: async () => [copy(state.ret)],
    listReturnItems: async () => copy(state.ret.items),
    retrieveOrderClaim: async () => { calls.push("parent:claim"); return { id: "parent", return_id: state.parentReturnId }; },
    retrieveOrderExchange: async () => { calls.push("parent:exchange"); return { id: "parent", return_id: state.parentReturnId }; },
    listOrderChangeActions: async () => copy(state.change.actions),
    updateOrderChangeActions: async (updates: any[]) => {
      calls.push("edit-action");
      for (const update of updates) Object.assign(state.change.actions.find((action: any) => action.id === update.id), copy(update));
      return copy(state.change.actions);
    },
    updateReturns: async (updates: any[]) => {
      calls.push("update-return:" + updates[0].status);
      if (failStatus && updates[0].status === "received") { failStatus = false; throw new Error("status write interrupted"); }
      for (const update of updates) Object.assign(state.ret, copy(update));
      return [copy(state.ret)];
    },
    updateReturnItems: async (updates: any[]) => {
      calls.push("update-items:" + updates[0].received_quantity);
      for (const update of updates) Object.assign(state.ret.items.find((item: any) => item.id === update.id), copy(update));
      return copy(state.ret.items);
    },
    confirmOrderChange: async () => {
      calls.push("native-confirm");
      assert.equal(state.change.status, "pending");
      state.change.status = "confirmed";
      state.received += 1;
      return [copy(state.change)];
    },
    undoLastChange: async (_id: string, previous: any) => {
      calls.push("native-undo");
      state.received -= 1;
      state.change.status = previous.status;
    },
    previewOrderChange: async () => {
      calls.push("preview");
      if (failPreview && ++previews === 2) throw new Error("fresh preview interrupted");
      return { id: "order", items: [{ id: "line", detail: { return_received_quantity: state.received } }] };
    },
  };
  const locking = {
    acquire: async (keys: string | string[], options?: { ownerId?: string | null; expire?: number }) => {
      for (const key of [keys].flat()) {
        acquisitions.push({ key, ...options });
        calls.push("acquire:" + key);
        if (locks.has(key)) {
          if (key.startsWith("b2b-return-receive:")) editQueued.resolve();
          await new Promise<void>((resolve) => queued.set(key, [...(queued.get(key) ?? []), resolve]));
        }
        locks.set(key, { ownerId: options?.ownerId }); calls.push("lock");
      }
    },
    release: async (keys: string | string[], options?: { ownerId?: string | null }) => {
      let success = true;
      for (const key of [keys].flat()) {
        const released = locks.has(key) && locks.get(key)?.ownerId === options?.ownerId;
        releases.push({ key, ownerId: options?.ownerId, released });
        if (!released) { success = false; continue; }
        calls.push("unlock"); locks.delete(key);
        queued.get(key)?.shift()?.();
      }
      return success;
    },
    execute: async <T>(keys: string | string[], fn: () => Promise<T>): Promise<T> => {
      calls.push("execute:" + [keys].flat().join(","));
      // Postgres execute uses advisory locks, independent from acquire's table.
      // Native inventory may use that domain; receipt handlers must never do so.
      assert.ok(![keys].flat().some((key) => key.startsWith("b2b-return-receive:")), "Return handlers must share acquire/release, not execute");
      return await fn();
    },
  };
  container.register({
    [Modules.ORDER]: asValue(order),
    [Modules.LOCKING]: asValue(locking),
    [Modules.INVENTORY]: asValue({ adjustInventory: async (levels: any[]) => {
      for (const level of levels) state.stocked += Number(level.adjustment);
      calls.push("inventory:" + levels.map((level) => level.adjustment).join(","));
      return levels.map(() => ({ id: "level" }));
    } }),
    remoteQuery: asValue(async (query: any) => {
      if (query.entryPoint === "return") return [copy(state.ret)];
      if (query.entryPoint === "orders") return [{ id: "order", version: 1 }];
      if (query.entryPoint === "order_change") {
        if (pauseActionRead && !pausedActionRead) {
          pausedActionRead = true;
          actionRead.resolve();
          await resumeActionRead.promise;
        }
        const statuses = query.variables?.filters?.status;
        return !statuses || statuses.includes(state.change.status) ? [copy(state.change)] : [];
      }
      throw new Error("Unexpected remote query: " + query.entryPoint);
    }),
    query: asValue({ graph: async (query: any) => {
      if (query.entity === "order") return { data: [{ id: "order", total: 0, currency_code: "eur", summary: { pending_difference: 0 } }] };
      if (["order_payment_collection", "payment_collection"].includes(query.entity)) return { data: [] };
      throw new Error("Unexpected graph query: " + query.entity);
    } }),
    [Modules.EVENT_BUS]: asValue({
      emit: async (messages: any) => {
        for (const message of [messages].flat()) {
          const group = message.metadata?.eventGroupId;
          assert.ok(group, "native business events must be grouped");
          pending.set(group, [...(pending.get(group) ?? []), copy(message)]);
        }
      },
      releaseGroupedEvents: async (group: string) => {
        released.push(...(pending.get(group) ?? [])); pending.delete(group);
        releaseStates.push(copy(state)); calls.push("events-released");
      },
      clearGroupedEvents: async (group: string) => { pending.delete(group); calls.push("events-cleared"); },
    }),
    logger: asValue({ info() {}, warn() {}, error() {}, debug() {} }),
  });
  return { container, state, before, calls, pending, released, releaseStates, locks, acquisitions, releases, locking, actionRead, resumeActionRead, editQueued };
}

test("native 2.25.1 accumulates the second receipt on ReturnItem", async () => {
  const f = fixture();
  await confirmReturnReceiveWorkflow(f.container).run({ input: { return_id: "ret" } });
  assert.equal(f.state.received, 2);
  assert.equal(f.state.stocked, 12);
  assert.equal(Number(f.state.ret.items[0].received_quantity), 2);
  assert.equal(f.state.ret.status, "received");
});

test("public composition completes the second receipt before business events release", async () => {
  const f = fixture();
  const { result } = await b2bConfirmReturnReceiveWorkflow(f.container).run({ input: { return_id: "ret" } });
  assert.equal(result.items![0].detail!.return_received_quantity, 2);
  assert.equal(f.state.stocked, 12);
  assert.equal(Number(f.state.ret.items[0].received_quantity), 2);
  assert.equal(f.state.ret.status, "received");
  assert.ok(f.state.ret.received_at);
  assert.deepEqual(f.calls.filter(call => call.startsWith("update-items:")), ["update-items:2"]);
  assert.ok(f.released.some((event) => event.name === "order.return_received"));
  assert.ok(f.releaseStates.every((state) => state.ret.status === "received" && Number(state.ret.items[0].received_quantity) === 2));
  assert.equal(f.pending.size, 0);
  assert.equal(f.locks.size, 0);
});

for (const fault of ["failStatus", "failPreview"] as const) {
  test(`${fault} compensates native effects without releasing business events`, async () => {
    const f = fixture({ [fault]: true });
    await assert.rejects(b2bConfirmReturnReceiveWorkflow(f.container).run({ input: { return_id: "ret" } }), (error: unknown) => {
      assert.ok(error && typeof error === "object" && "message" in error);
      assert.equal(error.message, fault === "failStatus" ? "status write interrupted" : "fresh preview interrupted");
      return true;
    });
    assert.equal(f.state.received, f.before.received);
    assert.equal(f.state.stocked, f.before.stocked);
    assert.equal(f.state.ret.status, f.before.ret.status);
    assert.ok(MathBN.eq(f.state.ret.items[0].received_quantity, f.before.ret.items[0].received_quantity));
    assert.ok(MathBN.eq(f.state.ret.items[0].damaged_quantity, f.before.ret.items[0].damaged_quantity));
    assert.equal(f.state.change.status, "pending");
    assert.equal(f.released.length, 0);
    assert.equal(f.pending.size, 0);
    assert.equal(f.locks.size, 0);
    assert.ok(f.calls.includes("native-undo"));
  });
}

test("concurrent confirmations are serialized; the second cannot apply an already confirmed receipt", async () => {
  const f = fixture();
  const outcomes = await Promise.allSettled([1, 2].map(() => b2bConfirmReturnReceiveWorkflow(f.container).run({ input: { return_id: "ret" } })));
  assert.equal(outcomes.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(outcomes.filter((result) => result.status === "rejected").length, 1);
  assert.equal(f.state.received, 2);
  assert.equal(f.state.stocked, 12);
  assert.equal(Number(f.state.ret.items[0].received_quantity), 2);
  assert.equal(f.calls.filter((call) => call === "native-confirm").length, 1);
  assert.equal(f.locks.size, 0);
});

test("an HTTP receipt edit between snapshot and native action read waits, then native rejects its applied change", async () => {
  const f = fixture({ pauseActionRead: true });
  const confirmation = b2bConfirmReturnReceiveWorkflow(f.container).run({ input: { return_id: "ret" } });
  await f.actionRead.promise;
  const edit = editReceiptItem({
    params: { id: "ret", action_id: "action" }, scope: f.container,
    validatedBody: { quantity: 2 }, queryConfig: { fields: ["id"] }, filterableFields: {},
  } as any, { json() { throw new Error("An applied receipt edit must not succeed"); } } as any);
  const rejectedEdit = assert.rejects(edit, (error: unknown) => {
    assert.ok(error && typeof error === "object" && "message" in error);
    assert.equal(error.message, "An active Order Change is required to proceed");
    return true;
  });
  // Observe the lock request itself; no sleep or scheduling-dependent delay.
  await f.editQueued.promise;
  assert.equal(f.state.change.actions[0].details.quantity, 1);
  assert.ok(!f.calls.includes("edit-action"));
  f.resumeActionRead.resolve();
  await confirmation;
  await rejectedEdit;
  assert.ok(!f.calls.includes("edit-action"));
  assert.equal(f.state.received, 2);
  assert.equal(f.state.stocked, 12);
  assert.equal(Number(f.state.ret.items[0].received_quantity), 2);
  assert.equal(f.state.ret.status, "received");
  assert.equal(f.locks.size, 0);
});

test("route lock awaits the handler's complete business promise and releases after rejection", async () => {
  const f = fixture();
  const businessWrite = deferred();
  const handlerStarted = deferred();
  const handler = withCompanyReturnLock(async () => {
    handlerStarted.resolve();
    await businessWrite.promise;
    throw new Error("handler DB write failed");
  });
  const result = handler({ params: { id: "ret" }, scope: f.container } as any, {} as any);
  await handlerStarted.promise;
  assert.ok(f.locks.has(companyReturnLockKey("ret")));
  const rejected = assert.rejects(result, /handler DB write failed/);
  businessWrite.resolve();
  await rejected;
  assert.equal(f.locks.size, 0);
});

for (const parent of ["claim", "exchange"] as const) {
  test(`${parent} cancellation resolves the linked Return and waits on the confirmation key`, async () => {
    const f = fixture();
    const key = companyReturnLockKey("ret");
    await f.locking.acquire(key);
    let called = false;
    const handler = withCompanyReturnParentLock(parent, async () => { called = true; return "native response"; });
    const result = handler({ params: { id: "parent" }, scope: f.container } as any, {} as any);
    await f.editQueued.promise;
    assert.equal(called, false);
    assert.ok(f.acquisitions.some((entry) => entry.key === key && typeof entry.ownerId === "string" && entry.expire === 120));
    await f.locking.release(key);
    assert.equal(await result, "native response");
    assert.equal(called, true);
    assert.equal(f.calls.filter((call) => call === "parent:" + parent).length, 2);
    assert.equal(f.locks.size, 0);
  });

  test(`${parent} without a Return keeps the native handler and takes no unrelated lock`, async () => {
    const f = fixture();
    f.state.parentReturnId = null;
    const handler = withCompanyReturnParentLock(parent, async () => "native response");
    assert.equal(await handler({ params: { id: "parent" }, scope: f.container } as any, {} as any), "native response");
    assert.equal(f.acquisitions.length, 0);
  });

  test(`${parent} changing its Return while queued is refused before the native cancellation`, async () => {
    const f = fixture();
    const key = companyReturnLockKey("ret");
    await f.locking.acquire(key);
    let called = false;
    const handler = withCompanyReturnParentLock(parent, async () => { called = true; });
    const result = handler({ params: { id: "parent" }, scope: f.container } as any, {} as any);
    const rejected = assert.rejects(result, /parent return changed/);
    await f.editQueued.promise;
    f.state.parentReturnId = "other";
    await f.locking.release(key);
    await rejected;
    assert.equal(called, false);
    assert.equal(f.locks.size, 0);
  });
}

test("successful handler invocations use distinct owners and release only their own acquired lease", async () => {
  const f = fixture();
  const handler = withCompanyReturnLock(async () => "native response");
  const request = { params: { id: "ret" }, scope: f.container } as any;
  assert.equal(await handler(request, {}), "native response");
  assert.equal(await handler(request, {}), "native response");
  const owners = f.acquisitions.map((entry) => entry.ownerId);
  assert.equal(owners.length, 2);
  assert.ok(owners.every((owner) => typeof owner === "string" && owner.length > 0));
  assert.notEqual(owners[0], owners[1]);
  assert.deepEqual(f.releases.map((entry) => ({ ownerId: entry.ownerId, released: entry.released })), owners.map((ownerId) => ({ ownerId, released: true })));
  assert.equal(f.locks.size, 0);
  assert.ok(!f.calls.some((call) => call.startsWith("execute:")));
});

test("an expired handler owner cannot release its successor's lease", async () => {
  const f = fixture();
  const started = deferred();
  const businessWrite = deferred();
  const handler = withCompanyReturnLock(async () => {
    started.resolve();
    await businessWrite.promise;
    return "native response";
  });
  const result = handler({ params: { id: "ret" }, scope: f.container } as any, {});
  await started.promise;
  const key = companyReturnLockKey("ret");
  const oldOwner = f.locks.get(key)!.ownerId;
  assert.ok(oldOwner);
  // Model expiry and a new successful acquisition, not elapsed wall time.
  f.locks.set(key, { ownerId: "successor" });
  businessWrite.resolve();
  assert.equal(await result, "native response");
  assert.equal(f.locks.get(key)?.ownerId, "successor");
  assert.deepEqual(f.releases[f.releases.length - 1], { key, ownerId: oldOwner, released: false });
  await f.locking.release(key, { ownerId: "successor" });
  assert.equal(f.locks.size, 0);
});
