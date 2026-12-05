import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { home, root } from "./config.mjs";
import {
  readJson,
  json,
  launch,
  shutdown,
  ready,
  runCommand,
} from "./engine.mjs";
import { database } from "./postgres.mjs";
import { application, linkRuntime } from "./runtime.mjs";
async function businessSnapshot(port) {
  const base = "http://127.0.0.1:" + port;
  const f = await fetch(base + "/demo/config").then((r) => r.json());
  const response = await fetch(base + "/auth/customer/emailpass", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(f.alice),
  });
  assert.ok(response.ok);
  const { token } = await response.json();
  const headers = {
    authorization: "Bearer " + token,
    "x-publishable-api-key": f.publishable_key,
  };
  const ids = [];
  for (const cid of Object.values(f.company_ids)) {
    const r = await fetch(base + "/store/b2b/companies/" + cid + "/orders", {
      headers,
    });
    if (r.status === 403) continue;
    assert.ok(r.ok);
    const data = await r.json();
    for (const o of data.orders) ids.push({ id: o.id, total: Number(o.total) });
  }
  return {
    company_ids: f.company_ids,
    orders: ids.sort((a, b) => a.id.localeCompare(b.id)),
  };
}
export async function upgrades(previous, snapshot, cache, run, packs, cluster) {
  if (!previous)
    return {
      status: "baseline",
      reason:
        "Aucune version précédemment validée ; la prochaine campagne testera la migration.",
    };
  const oldSnapshot = path.join(home, "runs", previous.id, "snapshot");
  const profiles = (
    await readJson(path.join(oldSnapshot, "starters/profiles.json"))
  ).filter((p) => ["company-shop", "professional-supplier"].includes(p.id));
  const receipts = [];
  for (const profile of profiles) {
    let server;
    try {
      const app = await application(
        oldSnapshot,
        previous.nativeRuntime,
        run,
        profile,
        previous.packs,
        cluster,
        { destination: path.join(run, "upgrade-apps", profile.id) },
      );
      async function boot(runtime, suffix) {
        server = await launch(
          process.execPath,
          [
            path.join(runtime, "node_modules/@medusajs/cli/cli.js"),
            "start",
            "--types",
            "--host",
            "127.0.0.1",
            "--port",
            String(app.backendPort),
          ],
          {
            cwd: app.dir,
            log: path.join(
              run,
              "logs",
              profile.id + "-upgrade-" + suffix + ".log",
            ),
          },
        );
        await ready("http://127.0.0.1:" + app.backendPort + "/health", server);
      }
      await boot(previous.nativeRuntime, "before");
      await runCommand(process.execPath, ["test.mjs"], {
        cwd: app.dir,
        env: {
          BACKEND_URL: "http://127.0.0.1:" + app.backendPort,
          STARTER_RECEIPT: path.join(
            run,
            "proofs",
            profile.id + "-upgrade-before.json",
          ),
        },
        log: path.join(run, "logs", profile.id + "-upgrade-before-http.log"),
      });
      const before = await businessSnapshot(app.backendPort);
      assert.ok(before.orders.length > 0);
      await shutdown(server);
      server = null;
      await new Promise((r) => setTimeout(r, 500));
      const nm = path.join(app.dir, "node_modules");
      for (const entry of await fs.readdir(nm)) {
        if (entry === "@b2b") continue;
        const file = path.join(nm, entry);
        if (!(await fs.lstat(file)).isSymbolicLink())
          throw Error("Unexpected non-cache dependency in upgrade host");
        await fs.unlink(file);
      }
      for (const entry of await fs.readdir(path.join(nm, "@b2b")))
        await fs.rm(path.join(nm, "@b2b", entry), { recursive: true });
      const pkg = await readJson(path.join(app.dir, "package.json"));
      const allowed = Object.fromEntries(
        Object.keys(pkg.dependencies)
          .filter((n) => n.startsWith("@b2b/"))
          .map((n) => [n, packs[n]]),
      );
      await linkRuntime(app.dir, cache, { packs: allowed });
      await runCommand(
        process.execPath,
        [path.join(cache, "node_modules/@medusajs/cli/cli.js"), "db:migrate"],
        {
          cwd: app.dir,
          log: path.join(run, "logs", profile.id + "-upgrade-migrate.log"),
        },
      );
      await boot(cache, "after");
      const after = await businessSnapshot(app.backendPort);
      assert.deepEqual(
        after,
        before,
        "Existing company/order IDs and totals must survive plugin upgrade",
      );
      receipts.push({
        profile: profile.id,
        status: "passed",
        preserved_orders: before.orders.length,
        from: previous.id,
      });
    } finally {
      await shutdown(server);
      await database(cluster, profile.id, { drop: true });
    }
  }
  await json(path.join(run, "proofs", "upgrade.json"), receipts);
  return { status: "passed", from: previous.id, profiles: receipts };
}
