import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { setTimeout as wait } from "node:timers/promises";
import Redis from "ioredis";
import { asValue } from "@medusajs/framework/awilix";
import { createMedusaContainer, Modules } from "@medusajs/framework/utils";
import { withCheckoutActor } from "../../src/lib/checkout-actor";

const dependencyRequire = createRequire(__filename);
const providerPath = path.join(path.dirname(dependencyRequire.resolve("@medusajs/locking-redis")), "services/redis-lock.js");
const { RedisLockingProvider } = dependencyRequire(providerPath);

test("Redis: live checkout remains exclusive beyond 120s; dead owner cannot be silently replaced and can be reconciled", {
  skip: !process.env.MANTA_TEST_REDIS_SERVER,
  timeout: 160_000,
}, async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "manta-checkout-redis-"));
  const socket = path.join(dir, "redis.sock");
  const server = spawn(process.env.MANTA_TEST_REDIS_SERVER!, ["--port", "0", "--unixsocket", socket, "--save", "", "--appendonly", "no"], { stdio: "ignore" });
  const redis = new Redis(socket, { lazyConnect: true, retryStrategy: null });
  let release!: () => void;
  let invocation: Promise<unknown> | undefined;
  try {
    for (let attempt = 0; ; attempt++) {
      try { await redis.connect(); break; } catch (error) {
        if (attempt === 40) throw error;
        await wait(50);
      }
    }
    const locking = new RedisLockingProvider({ redisClient: redis, prefix: "manta-regression:" }, {});
    const container = createMedusaContainer();
    const actor = { company_id: "company_a", cart_id: "cart_a", customer_id: "buyer_a" };
    container.register({
      [Modules.LOCKING]: asValue(locking),
      [Modules.CUSTOMER]: asValue({ retrieveCustomer: async () => ({ id: actor.customer_id }) }),
      b2b_core: asValue({
        retrieveCompany: async () => ({ id: actor.company_id, status: "active", currency_code: "eur" }),
        listBuyers: async () => [{ ...actor, active: true }],
        listCartContexts: async () => [actor],
      }),
      query: asValue({ graph: async () => ({ data: [{ id: actor.cart_id, currency_code: "eur" }] }) }),
    });
    let entered!: () => void;
    const started = new Promise<void>((resolve) => { entered = resolve; });
    const finish = new Promise<void>((resolve) => { release = resolve; });
    invocation = withCheckoutActor(actor, container, async () => { entered(); await finish; return "native_done"; }, "owner_a");
    await started;
    const keys = ["b2b-checkout:cart_a", "cart_a"];
    for (const key of keys) assert.equal(await redis.ttl(`manta-regression:${key}`), -1, "checkout uses persistent ownership, not a finite lease");
    await wait(121_000);
    for (const key of keys) {
      await assert.rejects(() => locking.acquire(key, { ownerId: "owner_b", expire: 30 }), /Failed to acquire/);
      assert.equal(await locking.release(key, { ownerId: "owner_b" }), false);
    }
    release();
    assert.equal(await invocation, "native_done");
    // The parent workflow owns release, not the native-child wrapper.
    assert.equal(await locking.release(keys, { ownerId: "owner_a" }), true);
    await locking.acquire(keys, { ownerId: "owner_b", expire: 0 });
    assert.equal(await locking.release(keys, { ownerId: "owner_a" }), false, "stale owner cannot release a successor");
    assert.equal(await locking.release(keys, { ownerId: "owner_b" }), true);

    // A real worker dies after taking non-expiring locks. Redis survives.
    const childScript = `const Redis=require(process.argv[1]);const {RedisLockingProvider}=require(process.argv[2]);
      const redis=new Redis(process.argv[3]);const locking=new RedisLockingProvider({redisClient:redis,prefix:'manta-regression:'},{});
      locking.acquire(['b2b-checkout:cart_a','cart_a'],{ownerId:'persisted_dead_owner',expire:0}).then(()=>process.send('held'));`;
    const child = spawn(process.execPath, ["-e", childScript, dependencyRequire.resolve("ioredis"), providerPath, socket], { stdio: ["ignore", "ignore", "ignore", "ipc"] });
    await new Promise<void>((resolve, reject) => {
      child.once("message", () => resolve());
      child.once("error", reject);
      child.once("exit", (code) => reject(new Error(`Worker exited before locking: ${code}`)));
    });
    child.kill("SIGKILL");
    await new Promise<void>((resolve) => child.once("exit", () => resolve()));
    for (const key of keys) await assert.rejects(() => locking.acquire(key, { ownerId: "new_attempt", expire: 30 }), /Failed to acquire/);
    // Only after confirming the prior process is stopped: same persisted owner resumes.
    await withCheckoutActor(actor, container, async () => "resumed", "persisted_dead_owner");
    assert.equal(await locking.release(keys, { ownerId: "persisted_dead_owner" }), true);
    await locking.acquire(keys, { ownerId: "new_attempt", expire: 30 });
    assert.equal(await locking.release(keys, { ownerId: "new_attempt" }), true);
  } finally {
    release?.();
    await invocation?.catch(() => undefined);
    redis.disconnect();
    server.kill("SIGTERM");
    await new Promise<void>((resolve) => server.exitCode !== null ? resolve() : server.once("exit", () => resolve()));
    await rm(dir, { recursive: true, force: true });
  }
});
