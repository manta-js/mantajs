import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const task = path.resolve(process.env.CORE_INTERRUPTION_TASK);
const fixtureDir = path.dirname(fileURLToPath(import.meta.url));
const lot = path.resolve(task, "../.."),
  repo = path.join(lot, "REPO");
const suffix = process.env.INTERRUPTION_RUN || "RUN";
assert.match(suffix, /^[A-Z][A-Z0-9_]*$/);
const out = path.join(task, "EVIDENCE", suffix),
  app = path.join(out, "APP"),
  pg = path.join(out, "PG"),
  redisDir = path.join(out, "REDIS");
await fs.mkdir(out, { recursive: true });
await fs.mkdir(path.join(out, "logs"), { recursive: true });
process.env.PATH =
  path.join(lot, "TOOLS/SHIMS") +
  ":" +
  path.join(lot, "TOOLS/BIN") +
  ":" +
  process.env.PATH;
process.env.NODE_OPTIONS =
  "--max-old-space-size=1536 --require " +
  path.join(lot, "TOOLS/runner-loopback.cjs");
process.env.MEDUSA_DISABLE_TELEMETRY = "true";
const { runCommand, launch, shutdown, ready } = await import(
  path.join(repo, "lab/engine.mjs")
);
const { createStarter } = await import(
  path.join(repo, "scripts/create-b2b-starter.mjs")
);
const { linkRuntime } = await import(path.join(repo, "lab/runtime.mjs"));
const require = createRequire(path.join(repo, "package.json"));
const { Client } = require("pg"),
  Redis = require("ioredis"),
  { Queue } = require("bullmq");
const dbUrl = "postgres://lab@127.0.0.1:55643/b2b_starter_company_shop",
  redisUrl = "redis://127.0.0.1:56379";
const bin = "/usr/lib/postgresql/16/bin",
  redisBin = path.join(lot, "TOOLS/REDIS/usr/bin/redis-server"),
  redisCli = path.join(lot, "TOOLS/REDIS/usr/bin/redis-cli");
const cli = path.join(repo, "node_modules/@medusajs/cli/cli.js");
const env = {
  DATABASE_URL: dbUrl,
  REDIS_URL: redisUrl,
  RECOVERY_PROOF_DIR: out,
  STARTER_ADMIN: "false",
  STARTER_HTTP_DEMO: "true",
  MEDUSA_WORKER_MODE: "shared",
  CORE_INTERRUPTION_FIXTURE: "owned-private-runner",
};
const redisEnv = {
  ...env,
  LD_LIBRARY_PATH: path.join(task, "TOOLS/LIBS/ROOT/usr/lib/x86_64-linux-gnu"),
};
const report = {
  started_at: new Date().toISOString(),
  status: "running",
  stages: [],
  limits: [
    "Step-boundary interruption only; no claim of a killed ORM micro-transaction or external PSP.",
    "Pinned native sync .run same-id does not advance an interrupted INVOKING step; this limitation is asserted separately from fresh HTTP checkout repair.",
  ],
};
const save = () =>
  fs.writeFile(
    path.join(out, "REPORT.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
async function stage(name, work) {
  if (
    process.env.CORE_INTERRUPTION_SCENARIO === "checkout-compensation" &&
    /^(checkout-native|checkout-committed|merchant-created|failure-after-real|crash-after-reservation)/.test(
      name,
    )
  ) {
    report.stages.push({ name, status: "skipped-focused-run" });
    return;
  }
  const entry = { name, status: "running" };
  report.stages.push(entry);
  await save();
  try {
    const result = await work();
    entry.status = "passed";
    return result;
  } catch (error) {
    entry.status = "failed";
    entry.error = error.message;
    throw error;
  } finally {
    await save();
  }
}
async function waitFor(test, label, ms = 60000) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    const value = await test();
    if (value) return value;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw Error("Timed out: " + label);
}
const json = async (file) =>
  JSON.parse(await fs.readFile(path.join(out, file), "utf8"));
const exists = async (file) => !!(await fs.stat(file).catch(() => null));
const run = async (args, name, options = {}) =>
  runCommand(args[0], args.slice(1), {
    cwd: app,
    env: args[0] === redisCli ? redisEnv : env,
    log: path.join(out, "logs", name + ".log"),
    ...options,
  });
let backend,
  redisProcess,
  redisOwned = false,
  pgStarted = false,
  pgClient,
  redis,
  queue;
async function startRedis() {
  redisOwned = false;
  redisProcess = await launch(
    redisBin,
    [
      "--bind",
      "127.0.0.1",
      "--port",
      "56379",
      "--pidfile",
      path.join(redisDir, "redis.pid"),
      "--dir",
      redisDir,
      "--appendonly",
      "yes",
      "--appendfsync",
      "always",
      "--save",
      "",
      "--daemonize",
      "no",
    ],
    { cwd: out, env: redisEnv, log: path.join(out, "logs/redis.log") },
  );
  redis = new Redis(redisUrl, { maxRetriesPerRequest: 1 });
  redis.on("error", () => {});
  await waitFor(async () => {
    try {
      return (await redis.ping()) === "PONG";
    } catch {
      return false;
    }
  }, "Redis readiness");
  const info = await redis.info("server");
  assert.equal(
    Number(info.match(/^process_id:(.+)$/m)[1].trim()),
    redisProcess.pid,
    "Redis port belongs to another process",
  );
  redisOwned = true;
}
async function startBackend(label) {
  backend = await launch(
    process.execPath,
    [cli, "start", "--host", "127.0.0.1", "--port", "9196"],
    {
      cwd: path.join(app, ".medusa/server"),
      env,
      log: path.join(out, "logs", label + ".log"),
    },
  );
  await ready("http://127.0.0.1:9196/health", backend);
}
async function orderState() {
  return {
    orders: (
      await pgClient.query(
        'select id, customer_id, status,email from "order" where deleted_at is null order by id',
      )
    ).rows,
    contexts: (
      await pgClient.query(
        "select id,order_id,company_id,customer_id,origin,placed_by_actor_type,placed_by_actor_id,snapshot_version,snapshot from b2b_order_context where deleted_at is null order by id",
      )
    ).rows,
    workflows: (
      await pgClient.query(
        "select workflow_id,transaction_id,state from workflow_execution where workflow_id in ('b2b-complete-company-cart','b2b-create-company-order') and deleted_at is null order by created_at",
      )
    ).rows,
  };
}
try {
  await stage("archive-and-ownership", async () => {
    const tar =
        process.env.CORE_INTERRUPTION_ARCHIVE ||
        path.join(lot, "EVIDENCE/BASELINE/b2b-core-0.2.0.tgz"),
      digest = createHash("sha256")
        .update(await fs.readFile(tar))
        .digest("hex");
    assert.equal(
      digest,
      process.env.EXPECTED_CORE_SHA256 ||
        "eafb87dafa0008aefa7f19cb4f13b47c036af1a1a5b6783c7b5c54ae0907a5ce",
    );
    report.archive = {
      candidate:
        process.env.CORE_INTERRUPTION_CANDIDATE ||
        "a346bfdd0ddd0395859c71e5708b372c3c52417d",
      file: tar,
      sha256: digest,
    };
    if (await exists(app))
      throw Error("Use a fresh REDIS_RUN; refusing existing app");
    for (const dir of [pg, redisDir]) {
      await fs.mkdir(dir, { recursive: true });
      const marker = path.join(dir, "OWNER.json");
      if ((await exists(path.join(dir, "data"))) && !(await exists(marker)))
        throw Error("Unowned data directory");
      await fs.writeFile(
        marker,
        JSON.stringify({
          owner: "medusa-redis-recovery",
          uid: process.getuid(),
          run: suffix,
        }),
      );
    }
    report.namespaces = {
      net: await fs.readlink("/proc/self/ns/net"),
      ipc: await fs.readlink("/proc/self/ns/ipc"),
    };
    report.versions = Object.fromEntries(
      await Promise.all(
        [
          "@medusajs/medusa",
          "@medusajs/event-bus-redis",
          "@medusajs/workflow-engine-redis",
          "@medusajs/locking-redis",
          "bullmq",
          "ioredis",
        ].map(async (n) => [
          n,
          JSON.parse(
            await fs.readFile(
              path.join(repo, "node_modules", n, "package.json"),
              "utf8",
            ),
          ).version,
        ]),
      ),
    );
    report.node = process.version;
    await createStarter("company-shop", app, {
      packs: { "@mantajs/core": tar },
      backendPort: 9196,
      frontPort: 8196,
    });
    await linkRuntime(app, repo, { packs: { "@mantajs/core": tar } });
    for (const name of [".vite", ".vite-temp", ".cache"]) {
      const target = path.join(app, "node_modules", name);
      if ((await fs.lstat(target).catch(() => null))?.isSymbolicLink())
        await fs.unlink(target);
      await fs.mkdir(target, { recursive: true });
    }
    const actual = await fs.realpath(path.join(app, "node_modules/@mantajs/core"));
    assert.ok(actual.startsWith(app + path.sep));
    report.archive.resolution = actual;
    const content =
      (await fs.readFile(path.join(app, ".env"), "utf8")).replace(
        /^DATABASE_URL=.*$/m,
        "DATABASE_URL=" + dbUrl,
      ) +
      "\nREDIS_URL=" +
      redisUrl +
      "\n";
    await fs.writeFile(path.join(app, ".env"), content, { mode: 0o600 });
  });
  await stage("postgres-owned-fresh", async () => {
    if (await exists(path.join(pg, "data/postmaster.pid")))
      throw Error("Refusing existing PostgreSQL PID");
    await run(
      [
        path.join(bin, "initdb"),
        "-D",
        path.join(pg, "data"),
        "-U",
        "lab",
        "--auth=trust",
        "--encoding=UTF8",
        "--no-locale",
      ],
      "pg-init",
      { cwd: out },
    );
    await run(
      [
        path.join(bin, "pg_ctl"),
        "-D",
        path.join(pg, "data"),
        "-l",
        path.join(pg, "postgres.log"),
        "-o",
        "-h 127.0.0.1 -p 55643 -k ''",
        "-w",
        "start",
      ],
      "pg-start",
      { cwd: out },
    );
    pgStarted = true;
    const c = new Client({
      connectionString: "postgres://lab@127.0.0.1:55643/postgres",
    });
    await c.connect();
    try {
      assert.equal(
        (await c.query("show data_directory")).rows[0].data_directory,
        path.join(pg, "data"),
      );
      await c.query("create database b2b_starter_company_shop");
    } finally {
      await c.end();
    }
  });
  await stage("redis-aof-start", async () => {
    await startRedis();
    assert.equal(await redis.dbsize(), 0);
    report.redisRunBefore = (await redis.info("server"))
      .match(/^run_id:(.+)$/m)[1]
      .trim();
    assert.match(await redis.info("persistence"), /aof_enabled:1/);
  });
  await stage("native-config-and-subscriber", async () => {
    await fs.writeFile(
      path.join(app, "medusa-config.ts"),
      `import {defineConfig,loadEnv} from '@medusajs/framework/utils';loadEnv(process.env.NODE_ENV||'development',process.cwd());const db=new URL(process.env.DATABASE_URL!);if(db.hostname!=='127.0.0.1'||db.pathname!=='/b2b_starter_company_shop'||db.port!=='55643')throw Error('Owned recovery database required');const redisUrl=process.env.REDIS_URL!;module.exports=defineConfig({admin:{disable:true},projectConfig:{databaseUrl:db.toString(),redisUrl,http:{storeCors:'http://127.0.0.1:8196',adminCors:'http://127.0.0.1:9196',authCors:'http://127.0.0.1:8196',jwtSecret:process.env.JWT_SECRET!,cookieSecret:process.env.COOKIE_SECRET!}},plugins:[{resolve:'@mantajs/core',options:{}}],modules:[{resolve:'@medusajs/medusa/event-bus-redis',options:{redisUrl,queueName:'recovery-events',workerOptions:{concurrency:2,lockDuration:4000,stalledInterval:1000,maxStalledCount:2},jobOptions:{attempts:6,backoff:{type:'fixed',delay:500},removeOnComplete:false,removeOnFail:false}}},{resolve:'@medusajs/medusa/workflow-engine-redis',options:{redis:{redisUrl,queueName:'recovery-workflows',jobQueueName:'recovery-workflow-jobs',workerOptions:{concurrency:2}}}},{resolve:'@medusajs/medusa/locking',options:{providers:[{resolve:'@medusajs/medusa/locking-redis',id:'recovery-redis',is_default:true,options:{redisUrl,namespace:'medusa_recovery_lock:'}}]}}]});`,
    );
    await fs.mkdir(path.join(app, "src/subscribers"), { recursive: true });
    await fs.copyFile(
      path.join(fixtureDir, "workflow-interruption-subscriber.ts"),
      path.join(app, "src/subscribers/interruption.ts"),
    );
    await fs.mkdir(path.join(app, "src/api/interruption"), { recursive: true });
    await fs.copyFile(
      path.join(fixtureDir, "workflow-interruption-route.ts"),
      path.join(app, "src/api/interruption/route.ts"),
    );
  });
  await stage("fresh-migrate-seed-build", async () => {
    for (const args of [
      ["db:migrate"],
      ["exec", "./src/scripts/seed.ts"],
      ["build"],
    ])
      await run(
        [process.execPath, cli, ...args],
        args[0] + "-" + (args[1]?.split("/").at(-1) || "app"),
        { timeout: 300000 },
      );
    const buildLog = await fs.readFile(
      path.join(out, "logs/build-app.log"),
      "utf8",
    );
    assert.ok(!/completed with errors|error TS\d+/.test(buildLog));
    for (const file of [".env", ".demo.json", "starter.json"])
      await fs.copyFile(
        path.join(app, file),
        path.join(app, ".medusa/server", file),
      );
    pgClient = new Client({ connectionString: dbUrl });
    await pgClient.connect();
    assert.equal((await orderState()).orders.length, 0);
  });
  await startBackend("backend-initial");
  const f = JSON.parse(await fs.readFile(path.join(app, ".demo.json"), "utf8"));
  let token;
  async function api(p, body, allowError = false) {
    const r = await fetch("http://127.0.0.1:9196" + p, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-publishable-api-key": f.publishable_key,
        ...(token ? { authorization: "Bearer " + token } : {}),
      },
      body: JSON.stringify(body),
    });
    const data = await r.json();
    if (!allowError)
      assert.ok(r.ok, JSON.stringify({ path: p, status: r.status, data }));
    return { status: r.status, data };
  }
  token = (
    await api("/auth/customer/emailpass", {
      email: "alice@example.test",
      password: "AliceDemo!2026",
    })
  ).data.token;
  const prefix = "/store/b2b/companies/" + f.company_ids.A;
  async function businessEvents() {
    try {
      return (
        await fs.readFile(path.join(out, "BUSINESS_EVENTS.jsonl"), "utf8")
      )
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line));
    } catch (error) {
      if (error.code === "ENOENT") return [];
      throw error;
    }
  }
  async function observeEvent(orderId) {
    const found = await waitFor(
      async () => {
        const events = (await businessEvents()).filter(
          (e) => e.data.order_id === orderId,
        );
        return events.length ? events : null;
      },
      "business event for " + orderId,
      15000,
    ).catch(() => []);
    return { order_id: orderId, events: found, observed: found.length > 0 };
  }
  async function snapshot() {
    return {
      ...(await orderState()),
      payments: (
        await pgClient.query(
          "select id,canceled_at,captured_at,payment_session_id,provider_id from payment where deleted_at is null order by id",
        )
      ).rows,
      payment_sessions: (
        await pgClient.query(
          "select id,status,payment_collection_id from payment_session where deleted_at is null order by id",
        )
      ).rows,
      carts: (
        await pgClient.query(
          "select id,completed_at from cart where deleted_at is null",
        )
      ).rows,
      reservations: (
        await pgClient.query(
          "select id,line_item_id,quantity from reservation_item where deleted_at is null order by id",
        )
      ).rows,
      levels: (
        await pgClient.query(
          "select id,stocked_quantity,reserved_quantity from inventory_level where deleted_at is null order by id",
        )
      ).rows,
    };
  }
  async function killAtBarrier(pending) {
    const barrier = await waitFor(async () => {
      try {
        return await json("BARRIER.json");
      } catch {
        return null;
      }
    }, "real workflow boundary");
    const stat = await fs.readFile("/proc/" + barrier.pid + "/stat", "utf8");
    assert.equal(
      Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[2]),
      backend.pid,
    );
    process.kill(-backend.pid, "SIGKILL");
    await waitFor(
      async () => backend.signalCode === "SIGKILL",
      "backend SIGKILL",
      10000,
    );
    backend = null;
    await pending;
    await fs.unlink(path.join(out, "BARRIER.json"));
    return barrier;
  }
  await stage(
    "checkout-native-created-before-placement-kill-resume",
    async () => {
      const cart = (
        await api(prefix + "/carts", {
          region_id: f.region_id,
          sales_channel_id: f.sales_channel_id,
          email: "interruption@example.test",
          shipping_address: { phone: "+33123456789" },
        })
      ).data.cart;
      await api(prefix + "/carts/" + cart.id + "/line-items", {
        variant_id: f.variant_id,
        quantity: 1,
      });
      await api(prefix + "/carts/" + cart.id + "/shipping-methods", {
        option_id: f.shipping_option_id,
      });
      await api(prefix + "/carts/" + cart.id + "/payment-sessions", {
        provider_id: "pp_system_default",
      });
      const input = {
        company_id: f.company_ids.A,
        cart_id: cart.id,
        customer_id: f.customer_ids.alice,
      };
      const request = {
        kind: "checkout",
        input,
        transaction_id: "proof_checkout",
        point: "b2b-record-company-placement",
      };
      const pending = api("/interruption", request).catch((error) => ({
        network_error: error.message,
      }));
      await waitFor(async () => {
        try {
          return await json("BARRIER.json");
        } catch {
          return null;
        }
      }, "checkout barrier");
      report.checkoutBefore = await snapshot();
      assert.equal(report.checkoutBefore.orders.length, 1);
      assert.equal(report.checkoutBefore.contexts.length, 1);
      assert.equal(report.checkoutBefore.contexts[0].placed_by_actor_id, null);
      assert.ok(
        report.checkoutBefore.carts.find((c) => c.id === cart.id).completed_at,
      );
      assert.ok(
        report.checkoutBefore.workflows.some(
          (w) => w.transaction_id === "proof_checkout",
        ),
      );
      report.checkoutBarrier = await killAtBarrier(pending);
      await startBackend("backend-checkout-resume");
      const resumed = (await api("/interruption", { ...request, point: null }))
        .data.result;
      report.checkoutResumed = resumed ?? null;
      report.checkoutRunProgressed = !!resumed;
      report.checkoutAfterNativeResume = await snapshot();
      assert.equal(
        resumed,
        undefined,
        "Pinned sync native .run does not resume an interrupted INVOKING step",
      );
      assert.equal(
        report.checkoutAfterNativeResume.contexts[0].placed_by_actor_id,
        null,
      );
      report.checkoutRetryStep = await api(
        "/interruption",
        {
          kind: "checkout",
          transaction_id: "proof_checkout",
          operation: "retry",
          idempotency_key: report.checkoutBarrier.idempotency_key,
        },
        true,
      );
      assert.equal(report.checkoutRetryStep.status, 200);
      report.checkoutResumeProgressed = !!(await waitFor(
        async () => {
          const s = await snapshot();
          return s.contexts[0].placed_by_actor_id === f.customer_ids.alice;
        },
        "manual retryStep placement recovery",
        60000,
      ).catch(() => false));
      await save();
      const heldKeys = await redis.keys(
        "medusa_recovery_lock:*" + cart.id + "*",
      );
      report.checkoutLockAfterCrash = await Promise.all(
        heldKeys.map(async (key) => ({ key, ttl_ms: await redis.pttl(key) })),
      );
      await waitFor(
        async () =>
          !(await redis.keys("medusa_recovery_lock:*" + cart.id + "*")).length,
        "crashed checkout lock TTL expiry",
        130000,
      );
      const replay = (await api(prefix + "/carts/" + cart.id + "/complete", {}))
        .data.order;
      assert.equal(replay.id, report.checkoutBefore.orders[0].id);
      report.checkoutAfter = await snapshot();
      assert.equal(report.checkoutAfter.orders.length, 1);
      assert.equal(report.checkoutAfter.contexts.length, 1);
      assert.equal(
        report.checkoutAfter.contexts[0].placed_by_actor_id,
        f.customer_ids.alice,
      );
      assert.equal(
        report.checkoutAfter.contexts[0].snapshot.contact_email,
        "interruption@example.test",
      );
      await pgClient.query(
        "update b2b_buyer set active=false where company_id=$1 and customer_id=$2",
        [f.company_ids.A, f.customer_ids.alice],
      );
      const revoked = await api(
        prefix + "/carts/" + cart.id + "/complete",
        {},
        true,
      );
      report.revokedReplay = revoked;
      assert.ok([403, 404].includes(revoked.status));
      await pgClient.query(
        "update b2b_buyer set active=true where company_id=$1 and customer_id=$2",
        [f.company_ids.A, f.customer_ids.alice],
      );
      assert.deepEqual(
        (await snapshot()).contexts,
        report.checkoutAfter.contexts,
      );
      report.checkoutBusinessEvent = await observeEvent(replay.id);
    },
  );
  await stage(
    "checkout-committed-response-lost-fresh-http-replay",
    async () => {
      const before = await snapshot();
      const cart = (
        await api(prefix + "/carts", {
          region_id: f.region_id,
          sales_channel_id: f.sales_channel_id,
          email: "lost-response@example.test",
          shipping_address: { phone: "+33123456789" },
        })
      ).data.cart;
      await api(prefix + "/carts/" + cart.id + "/line-items", {
        variant_id: f.variant_id,
        quantity: 1,
      });
      await api(prefix + "/carts/" + cart.id + "/shipping-methods", {
        option_id: f.shipping_option_id,
      });
      await api(prefix + "/carts/" + cart.id + "/payment-sessions", {
        provider_id: "pp_system_default",
      });
      const pending = api("/interruption", {
        kind: "checkout",
        input: {
          company_id: f.company_ids.A,
          cart_id: cart.id,
          customer_id: f.customer_ids.alice,
        },
        transaction_id: "proof_lost_response",
        lost_response: true,
      }).catch((error) => ({ network_error: error.message }));
      await waitFor(async () => {
        try {
          return await json("BARRIER.json");
        } catch {
          return null;
        }
      }, "committed before response");
      report.lostResponseBefore = await snapshot();
      assert.equal(
        report.lostResponseBefore.orders.length,
        before.orders.length + 1,
      );
      assert.equal(
        report.lostResponseBefore.contexts.length,
        before.contexts.length + 1,
      );
      assert.equal(
        report.lostResponseBefore.reservations.length,
        before.reservations.length + 1,
      );
      report.lostResponseBarrier = await killAtBarrier(pending);
      await startBackend("backend-lost-response-replay");
      const replay = (await api(prefix + "/carts/" + cart.id + "/complete", {}))
        .data.order;
      assert.equal(replay.id, report.lostResponseBarrier.result.order_id);
      report.lostResponseAfter = await snapshot();
      assert.deepEqual(
        report.lostResponseAfter.contexts,
        report.lostResponseBefore.contexts,
      );
      assert.deepEqual(
        report.lostResponseAfter.reservations,
        report.lostResponseBefore.reservations,
      );
      assert.equal(
        report.lostResponseAfter.orders.length,
        report.lostResponseBefore.orders.length,
      );
      report.lostResponseBusinessEvent = await observeEvent(replay.id);
      assert.ok(report.lostResponseBusinessEvent.observed);
      assert.ok(
        report.lostResponseBusinessEvent.events.every(
          (e) => e.data.event_id === "b2b.order.placed:" + replay.id,
        ),
      );
    },
  );
  const merchantInput = {
    company_id: f.company_ids.A,
    region_id: f.region_id,
    sales_channel_id: f.sales_channel_id,
    email: "merchant-interruption@example.test",
    shipping_phone: "+33123456789",
    items: [{ variant_id: f.variant_id, quantity: 2 }],
    actor_id: "proof_merchant",
    origin: "admin",
  };
  await stage(
    "merchant-created-contact-context-before-reservation-kill-resume",
    async () => {
      const before = await snapshot();
      const request = {
        kind: "merchant",
        input: merchantInput,
        transaction_id: "proof_merchant",
        point: "b2b-query-created-order-inventory",
      };
      const pending = api("/interruption", request).catch((error) => ({
        network_error: error.message,
      }));
      await waitFor(async () => {
        try {
          return await json("BARRIER.json");
        } catch {
          return null;
        }
      }, "merchant barrier");
      report.merchantBefore = await snapshot();
      assert.equal(
        report.merchantBefore.orders.length,
        before.orders.length + 1,
      );
      assert.equal(
        report.merchantBefore.contexts.length,
        before.contexts.length + 1,
      );
      assert.deepEqual(report.merchantBefore.reservations, before.reservations);
      const context = report.merchantBefore.contexts.find(
        (c) => !before.contexts.some((b) => b.id === c.id),
      );
      assert.equal(context.placed_by_actor_id, "proof_merchant");
      assert.equal(context.snapshot.contact_email, merchantInput.email);
      assert.equal(
        report.merchantBefore.orders.find((o) => o.id === context.order_id)
          .email,
        merchantInput.email,
      );
      report.merchantBarrier = await killAtBarrier(pending);
      await startBackend("backend-merchant-resume");
      report.merchantResumed =
        (await api("/interruption", { ...request, point: null })).data.result ??
        null;
      assert.equal(report.merchantResumed, null);
      report.merchantRetryStep = await api(
        "/interruption",
        {
          kind: "merchant",
          transaction_id: "proof_merchant",
          operation: "retry",
          idempotency_key: report.merchantBarrier.idempotency_key,
        },
        true,
      );
      assert.equal(report.merchantRetryStep.status, 200);
      report.merchantResumeProgressed = !!(await waitFor(
        async () => {
          const s = await snapshot();
          return s.reservations.length === before.reservations.length + 1;
        },
        "manual retryStep merchant reservation recovery",
        60000,
      ).catch(() => false));
      report.merchantAfter = await snapshot();
      assert.equal(
        report.merchantAfter.orders.length,
        report.merchantBefore.orders.length,
      );
      if (report.merchantResumeProgressed) {
        assert.equal(
          report.merchantAfter.reservations.length,
          before.reservations.length + 1,
        );
        report.merchantBusinessEvent = await observeEvent(context.order_id);
      } else {
        assert.deepEqual(
          report.merchantAfter.reservations,
          before.reservations,
        );
      }
    },
  );
  await stage("failure-after-real-reservation-compensates", async () => {
    const before = await snapshot();
    const failed = await api(
      "/interruption",
      {
        kind: "merchant",
        input: merchantInput,
        transaction_id: "proof_compensation",
        point: "b2b-company-order-placement-event",
        fault: true,
      },
      true,
    );
    report.compensationResponse = failed;
    report.compensationBoundary = await json("BARRIER.json");
    assert.equal(
      report.compensationBoundary.reservations.length,
      before.reservations.length + 1,
      "Real reservation exists before fault",
    );
    assert.ok(failed.status >= 400);
    assert.match(
      await fs.readFile(
        path.join(out, "logs/backend-merchant-resume.log"),
        "utf8",
      ),
      /Controlled interruption after reservation/,
    );
    report.compensationAfter = await snapshot();
    report.businessEventsAfterCompensation = await businessEvents();
    assert.equal(report.compensationAfter.orders.length, before.orders.length);
    assert.equal(
      report.compensationAfter.contexts.length,
      before.contexts.length,
    );
    assert.deepEqual(
      report.compensationAfter.reservations,
      before.reservations,
    );
    assert.deepEqual(report.compensationAfter.levels, before.levels);
  });
  await stage("checkout-crash-then-persisted-compensation", async () => {
    await fs.unlink(path.join(out, "BARRIER.json")).catch(() => {});
    const cart = (
      await api(prefix + "/carts", {
        region_id: f.region_id,
        sales_channel_id: f.sales_channel_id,
        email: "checkout-compensation@example.test",
        shipping_address: { phone: "+33123456789" },
      })
    ).data.cart;
    await api(prefix + "/carts/" + cart.id + "/line-items", {
      variant_id: f.variant_id,
      quantity: 1,
    });
    await api(prefix + "/carts/" + cart.id + "/shipping-methods", {
      option_id: f.shipping_option_id,
    });
    await api(prefix + "/carts/" + cart.id + "/payment-sessions", {
      provider_id: "pp_system_default",
    });
    const businessMetadata = {
      flow: {
        modelId: "business-metadata-not-a-workflow",
        transactionId: "business-only",
        definition: {},
        steps: {},
      },
      context: { payload: "preserve as business data" },
      errors: [],
    };
    await pgClient.query(
      "update cart set metadata=coalesce(metadata,'{}'::jsonb)||$1::jsonb where id=$2",
      [JSON.stringify({ business_snapshot_shape: businessMetadata }), cart.id],
    );
    const before = await snapshot();
    const pending = api("/interruption", {
      kind: "checkout",
      input: {
        company_id: f.company_ids.A,
        cart_id: cart.id,
        customer_id: f.customer_ids.alice,
      },
      transaction_id: "proof_checkout_compensation",
      point: "b2b-record-company-placement",
    }).catch((error) => ({ network_error: error.message }));
    await waitFor(async () => {
      try {
        return await json("BARRIER.json");
      } catch {
        return null;
      }
    }, "checkout before compensation crash");
    report.checkoutCompensationBefore = await snapshot();
    assert.equal(
      report.checkoutCompensationBefore.orders.length,
      before.orders.length + 1,
    );
    assert.equal(
      report.checkoutCompensationBefore.reservations.length,
      before.reservations.length + 1,
    );
    report.checkoutCompensationBarrier = await killAtBarrier(pending);
    await startBackend("backend-checkout-compensation");
    report.checkoutCompensationRetry = await api("/interruption", {
      kind: "checkout",
      transaction_id: "proof_checkout_compensation",
      operation: "retry",
      idempotency_key: report.checkoutCompensationBarrier.idempotency_key,
      point: "b2b-record-company-placement",
      fault: true,
      persist_interceptor: true,
    });
    await waitFor(async () => {
      try {
        return await json("BARRIER.json");
      } catch {
        return null;
      }
    }, "resumed checkout fault");
    report.checkoutCompensationCompleted = !!(await waitFor(
      async () => {
        const state = await snapshot();
        return (
          state.orders.length === before.orders.length &&
          state.contexts.length === before.contexts.length &&
          state.reservations.length === before.reservations.length
        );
      },
      "checkout persisted compensation complete",
      30000,
    ).catch(() => false));
    report.checkoutCompensationAfter = await snapshot();
    await save();
    assert.ok(
      report.checkoutCompensationCompleted,
      "Checkout compensation removes native Order/context/reservation after restart",
    );
    assert.equal(
      report.checkoutCompensationAfter.carts.find((c) => c.id === cart.id)
        .completed_at,
      null,
    );
    assert.deepEqual(report.checkoutCompensationAfter.levels, before.levels);
    const authorizedPayment = report.checkoutCompensationBefore.payments.find(
      (payment) =>
        !before.payments.some((existing) => existing.id === payment.id),
    );
    assert.ok(authorizedPayment);
    const canceledPayment = report.checkoutCompensationAfter.payments.find(
      (payment) => payment.id === authorizedPayment.id,
    );
    assert.ok(canceledPayment?.canceled_at);
    assert.equal(canceledPayment.captured_at, null);

    const failedOrder = report.checkoutCompensationBefore.orders.find(
      (o) => !before.orders.some((b) => b.id === o.id),
    );
    assert.ok(
      !(await businessEvents()).some((e) => e.data.order_id === failedOrder.id),
    );
    await shutdown(backend);
    backend = null;
    await startBackend("backend-checkout-compensation-retry");
    report.stalePaymentRetry = await api(
      prefix + "/carts/" + cart.id + "/complete",
      {},
      true,
    );
    report.stalePaymentRetryState = await snapshot();
    await save();
    assert.equal(
      report.stalePaymentRetry.status,
      400,
      "Canceled authorization must not place another Order",
    );
    assert.match(
      report.stalePaymentRetry.data.message,
      /cancel.*payment.sessions/i,
    );
    assert.equal(
      report.stalePaymentRetryState.orders.length,
      before.orders.length,
    );
    // Native compensation cancels the authorization; a fresh attempt renews it.
    await api(prefix + "/carts/" + cart.id + "/payment-sessions", {
      provider_id: "pp_system_default",
    });
    const order = (await api(prefix + "/carts/" + cart.id + "/complete", {}))
      .data.order;
    assert.ok(order.id);
    assert.notEqual(order.id, failedOrder.id);
    report.checkoutCompensationPublicRetry = await snapshot();
    assert.ok(
      report.checkoutCompensationPublicRetry.payments.some(
        (payment) =>
          !report.checkoutCompensationBefore.payments.some(
            (existing) => existing.id === payment.id,
          ) &&
          !payment.canceled_at &&
          !payment.captured_at,
      ),
      "Renewed payment session must produce a fresh uncanceled authorization",
    );
    await fs.unlink(path.join(out, "BARRIER.json")).catch(() => {});
  });
  await stage(
    "crash-after-reservation-then-persisted-compensation",
    async () => {
      await fs.unlink(path.join(out, "BARRIER.json")).catch(() => {});
      const before = await snapshot();
      const pending = api("/interruption", {
        kind: "merchant",
        input: merchantInput,
        transaction_id: "proof_persisted_compensation",
        point: "b2b-company-order-placement-event",
      }).catch((error) => ({ network_error: error.message }));
      await waitFor(async () => {
        try {
          return await json("BARRIER.json");
        } catch {
          return null;
        }
      }, "reservation before crash");
      report.persistedCompensationBefore = await snapshot();
      assert.equal(
        report.persistedCompensationBefore.orders.length,
        before.orders.length + 1,
      );
      assert.equal(
        report.persistedCompensationBefore.contexts.length,
        before.contexts.length + 1,
      );
      assert.equal(
        report.persistedCompensationBefore.reservations.length,
        before.reservations.length + 1,
      );
      report.persistedCompensationBarrier = await killAtBarrier(pending);
      await startBackend("backend-persisted-compensation");
      report.persistedCompensationRetry = await api("/interruption", {
        kind: "merchant",
        transaction_id: "proof_persisted_compensation",
        operation: "retry",
        idempotency_key: report.persistedCompensationBarrier.idempotency_key,
        point: "b2b-company-order-placement-event",
        fault: true,
        persist_interceptor: true,
      });
      await waitFor(async () => {
        try {
          return await json("BARRIER.json");
        } catch {
          return null;
        }
      }, "resumed fault after reservation");
      report.persistedCompensationFault = await json("BARRIER.json");
      report.persistedCompensationCompleted = !!(await waitFor(
        async () => {
          const state = await snapshot();
          return (
            state.orders.length === before.orders.length &&
            state.contexts.length === before.contexts.length &&
            state.reservations.length === before.reservations.length
          );
        },
        "persisted compensation complete",
        30000,
      ).catch(() => false));
      report.persistedCompensationAfter = await snapshot();
      await save();
      assert.ok(
        report.persistedCompensationCompleted,
        "Persisted compensation must remove Order, context and reservation",
      );
      assert.deepEqual(report.persistedCompensationAfter.levels, before.levels);
      const failedOrder = report.persistedCompensationBefore.orders.find(
        (o) => !before.orders.some((b) => b.id === o.id),
      );
      assert.ok(
        !(await businessEvents()).some(
          (e) => e.data.order_id === failedOrder.id,
        ),
      );
    },
  );
  if (process.env.CORE_INTERRUPTION_SCENARIO !== "checkout-compensation") {
    report.recoveryQualification =
      report.checkoutResumeProgressed && report.merchantResumeProgressed
        ? "manual retryStep recovered both original transactions"
        : "blocked: manual retryStep did not complete original transactions";
    assert.ok(
      report.checkoutResumeProgressed,
      "Original checkout transaction must resume through retryStep",
    );
    assert.ok(
      report.merchantResumeProgressed,
      "Original merchant transaction must resume through retryStep",
    );
    assert.ok(
      report.checkoutBusinessEvent.observed,
      "Recovered checkout emits business event",
    );
    assert.ok(
      report.merchantBusinessEvent?.observed,
      "Recovered merchant order emits business event",
    );
  }
  report.status = "passed";
} catch (error) {
  report.status = "failed";
  report.error = error.stack || error.message;
} finally {
  await shutdown(backend).catch((error) => {
    report.backendCleanup = error.message;
  });
  await queue?.close().catch(() => {});
  await redis?.quit().catch(() => {});
  if (redisProcess && redisProcess.exitCode === null) {
    if (redisOwned) {
      try {
        await run(
          [redisCli, "-h", "127.0.0.1", "-p", "56379", "shutdown", "nosave"],
          "redis-final-stop",
          { cwd: out },
        );
      } catch {
        await shutdown(redisProcess);
      }
    } else {
      await shutdown(redisProcess);
    }
  }
  await pgClient?.end().catch(() => {});
  if (pgStarted)
    await run(
      [
        path.join(bin, "pg_ctl"),
        "-D",
        path.join(pg, "data"),
        "-m",
        "fast",
        "-w",
        "stop",
      ],
      "pg-final-stop",
      { cwd: out },
    ).catch((error) => {
      report.pgCleanup = error.message;
      report.status = "failed";
    });
  report.completed_at = new Date().toISOString();
  await save();
}
console.log(
  JSON.stringify({
    status: report.status,
    proof: path.join(out, "REPORT.json"),
    error: report.error,
  }),
);
process.exitCode = report.status === "passed" ? 0 : 1;
