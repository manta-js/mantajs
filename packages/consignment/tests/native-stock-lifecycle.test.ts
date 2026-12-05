import assert from "node:assert/strict";
import { test } from "node:test";
import { EventEmitter } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { InMemoryLockingProvider } from "@medusajs/locking/dist/providers/in-memory";
import { NativeStockCoordinator } from "../src/lib/native-stock-coordinator";
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
}
for (const event of ["finish", "close", "error"])
  test(`response ${event}: holds after next returns, releases on terminal event`, async () => {
    const locking = new InMemoryLockingProvider(),
      c = new NativeStockCoordinator(locking, ["item-a"]),
      res = new EventEmitter();
    const dispatched = deferred();
    const job = c.response(res, () => dispatched.resolve());
    await dispatched.promise;
    let entered = false;
    const probe = locking.execute("item-a", async () => {
      entered = true;
    });
    await delay(10);
    assert.equal(entered, false);
    res.emit(event);
    await job;
    await probe;
    assert.equal(entered, true);
  });
test("close during a write retains lock until actual method completion; later work reacquires", async () => {
  const locking = new InMemoryLockingProvider(),
    c = new NativeStockCoordinator(locking, ["item-a"]),
    res = new EventEmitter(),
    writing = deferred(),
    gate = deferred();
  let completed = false;
  // Controlled service promise is a lifecycle unit fixture; integration uses actual native services/HTTP.
  const inventory = c.inventory({
    async updateInventoryLevels() {
      writing.resolve();
      await gate.promise;
      completed = true;
    },
  });
  let write!: Promise<any>;
  const response = c.response(res, () => {
    write = inventory.updateInventoryLevels({});
  });
  await writing.promise;
  res.emit("close");
  let probed = false;
  const probe = locking.execute("item-a", async () => {
    assert.equal(completed, true);
    probed = true;
  });
  await delay(10);
  assert.equal(probed, false);
  gate.resolve();
  await write;
  await response;
  await probe;
  const occupied = deferred(),
    release = deferred();
  const blocker = locking.execute("item-a", async () => {
    occupied.resolve();
    await release.promise;
  });
  await occupied.promise;
  completed = false;
  const late = inventory.updateInventoryLevels({});
  await delay(10);
  assert.equal(completed, false);
  release.resolve();
  await blocker;
  await late;
  assert.equal(completed, true);
});
test("native nested item execute and adjust reuse one lease; detached contexts expire", async () => {
  const locking = new InMemoryLockingProvider(),
    c = new NativeStockCoordinator(locking, []);
  let called = 0;
  const inventory = c.inventory({
    async adjustInventory() {
      called++;
    },
  });
  await c
    .lockingFacade()
    .execute(["item-b", "item-a", "item-a"], () =>
      inventory.adjustInventory([
        { inventoryItemId: "item-a" },
        { inventoryItemId: "item-b" },
      ]),
    );
  assert.equal(called, 1);
  const start = deferred(),
    occupied = deferred(),
    release = deferred();
  let late!: Promise<any>;
  await c.lockingFacade().execute(["item-a"], async () => {
    late = (async () => {
      await start.promise;
      await inventory.adjustInventory([{ inventoryItemId: "item-a" }]);
    })();
  });
  const blocker = locking.execute("item-a", async () => {
    occupied.resolve();
    await release.promise;
  });
  await occupied.promise;
  start.resolve();
  await delay(10);
  assert.equal(called, 1);
  release.resolve();
  await blocker;
  await late;
  assert.equal(called, 2);
  await locking.execute(["item-a", "item-b"], async () => {});
});
test("synchronous dispatch failure releases the native locks", async () => {
  const locking = new InMemoryLockingProvider(),
    c = new NativeStockCoordinator(locking, ["item-a"]);
  await assert.rejects(
    c.response(new EventEmitter(), () => {
      throw Error("dispatch");
    }),
    /dispatch/,
  );
  await locking.execute("item-a", async () => {});
});
