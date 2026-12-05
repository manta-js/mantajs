import { pruneRuns } from "./retention.mjs";
import { upgrades } from "./upgrade.mjs";
import fs from "node:fs/promises";
import path from "node:path";
import { root, home, plugins, inputs } from "./config.mjs";
import {
  exists,
  json,
  readJson,
  fingerprint,
  snapshot,
  withLock,
  runCommand,
  launch,
  shutdown,
  ready,
  stopRecord,
} from "./engine.mjs";
import { postgres, database } from "./postgres.mjs";
import { nativeRuntime, compileAndPack, application } from "./runtime.mjs";
import { report } from "./report.mjs";
import { browserProof } from "./browser.mjs";
export async function campaign() {
  return withLock(home, async () => {
    const priorAttempt = await readJson(path.join(home, "latest.json"));
    const started = new Date().toISOString();
    const id = started.replace(/[^0-9]/g, "").slice(0, 17) + "-" + process.pid;
    const dir = path.join(home, "runs", id);
    await fs.mkdir(path.join(dir, "logs"), { recursive: true });
    await fs.mkdir(path.join(dir, "proofs"));
    const run = {
      id,
      started,
      status: "running",
      fingerprint: await fingerprint(root, inputs),
      stages: [],
      profiles: [],
      packages: [],
      logs: [],
    };
    const save = async () => {
      run.logs = (await fs.readdir(path.join(dir, "logs"))).filter((x) =>
        x.endsWith(".log"),
      );
      await report(run);
    };
    async function stage(name, work) {
      const entry = { name, status: "running" };
      run.stages.push(entry);
      await save();
      const start = Date.now();
      try {
        const result = await work();
        entry.status = "passed";
        return result;
      } catch (e) {
        entry.status = "failed";
        throw e;
      } finally {
        entry.seconds = Math.round((Date.now() - start) / 100) / 10;
        await save();
      }
    }
    const previousAttempt = priorAttempt;
    if (previousAttempt?.status === "running" && previousAttempt.id !== id) {
      const abandoned = path.join(home, "runs", previousAttempt.id);
      for (const record of await readJson(
        path.join(abandoned, "resources.json"),
        [],
      ))
        await stopRecord(record);
      const recovery = await postgres("test");
      for (const profile of await readJson(
        path.join(root, "starters/profiles.json"),
      ))
        await database(recovery, profile.id, { drop: true });
      previousAttempt.status = "failed";
      previousAttempt.error =
        "Campagne interrompue ; ressources récupérées au démarrage suivant";
      previousAttempt.finished = new Date().toISOString();
      await json(path.join(abandoned, "report.json"), previousAttempt);
    }
    let cluster;
    const children = [];
    const databases = [];
    try {
      const snap = path.join(dir, "snapshot");
      await stage("Instantané des sources", () => snapshot(root, snap, inputs));
      const snapHash = await fingerprint(snap, inputs);
      if (snapHash !== run.fingerprint)
        throw Error(
          "Sources changed while taking the snapshot; retry with a stable tree",
        );
      const cache = await stage("Dépendances natives et patchs", () =>
        nativeRuntime(snap),
      );
      run.nativeRuntime = cache;
      const packed = await stage(
        "Builds, unités et archives des plugins de la recette",
        () => compileAndPack(snap, cache, dir),
      );
      run.packages = packed.manifest;
      run.packs = packed.packs;
      cluster = await stage("PostgreSQL isolé pour les tests", () =>
        postgres("test"),
      );
      const previous = await readJson(path.join(home, "last-success.json"));
      run.upgrade = await stage(
        "Migrations depuis la dernière version validée",
        () => upgrades(previous, snap, cache, dir, packed.packs, cluster),
      );
      const profiles = await readJson(
        path.join(snap, "starters/profiles.json"),
      );
      for (const profile of profiles) {
        const result = { id: profile.id, status: "running" };
        run.profiles.push(result);
        await save();
        let backend, front;
        try {
          await stage(profile.id, async () => {
            databases.push(profile.id);
            const app = await application(
              snap,
              cache,
              dir,
              profile,
              packed.packs,
              cluster,
            );
            const env = { MEDUSA_DISABLE_TELEMETRY: "true" };
            const build = path.join(dir, "logs", profile.id + "-build.log");
            await runCommand(
              process.execPath,
              [path.join(cache, "node_modules/@medusajs/cli/cli.js"), "build"],
              { cwd: app.dir, env, log: build },
            );
            if (
              !(await fs.readFile(build, "utf8")).includes(
                "Backend build completed successfully",
              )
            )
              throw Error("Backend compilation failed: " + profile.id);
            await runCommand(
              process.execPath,
              [
                path.join(cache, "node_modules/typescript/bin/tsc"),
                "--noEmit",
                "-p",
                "storefront/tsconfig.json",
              ],
              {
                cwd: app.dir,
                log: path.join(dir, "logs", profile.id + "-front-types.log"),
              },
            );
            await runCommand(
              process.execPath,
              [path.join(cache, "node_modules/vite/bin/vite.js"), "build"],
              {
                cwd: path.join(app.dir, "storefront"),
                log: path.join(dir, "logs", profile.id + "-front-build.log"),
              },
            );
            backend = await launch(
              process.execPath,
              [
                path.join(cache, "node_modules/@medusajs/cli/cli.js"),
                "start",
                "--types",
                "--host",
                "127.0.0.1",
                "--port",
                String(app.backendPort),
              ],
              {
                cwd: app.dir,
                env,
                log: path.join(dir, "logs", profile.id + "-backend.log"),
              },
            );
            children.push(backend);
            await json(
              path.join(dir, "resources.json"),
              children.map((c) => c.labRecord),
            );
            await ready(`http://127.0.0.1:${app.backendPort}/health`, backend);
            await runCommand(process.execPath, ["test.mjs"], {
              cwd: app.dir,
              env: {
                BACKEND_URL: `http://127.0.0.1:${app.backendPort}`,
                STARTER_RECEIPT: path.join(dir, "proofs", profile.id + ".json"),
              },
              log: path.join(dir, "logs", profile.id + "-http.log"),
            });
            result.http = (
              await readJson(path.join(dir, "proofs", profile.id + ".json"))
            ).http_checks;
            if (profile.quotes) {
              await runCommand(
                process.execPath,
                [path.join(snap, "scripts/verify-starter-quotes.mjs")],
                {
                  cwd: root,
                  env: {
                    BACKEND_URL: `http://127.0.0.1:${app.backendPort}`,
                    QUOTE_RECEIPT: path.join(dir, "proofs", "quotes.json"),
                  },
                  log: path.join(dir, "logs", "quotes.log"),
                },
              );
              run.quotes = (
                await readJson(path.join(dir, "proofs/quotes.json"))
              ).http_checks;
            }
            front = await launch(
              process.execPath,
              [
                path.join(cache, "node_modules/vite/bin/vite.js"),
                "--host",
                "127.0.0.1",
                "--port",
                String(app.frontPort),
              ],
              {
                cwd: path.join(app.dir, "storefront"),
                log: path.join(dir, "logs", profile.id + "-frontend.log"),
              },
            );
            children.push(front);
            await json(
              path.join(dir, "resources.json"),
              children.map((c) => c.labRecord),
            );
            await ready(
              `http://127.0.0.1:${app.frontPort}/starters/${profile.id}/`,
              front,
            );
            result.browser = (
              await browserProof(app, path.join(dir, "proofs"))
            ).length;
            result.status = "passed";
          });
        } catch (e) {
          result.status = "failed";
          result.error = e.message;
          run.error =
            e.message; /* Continue the other independent recipes to retain a complete matrix. */
        } finally {
          await shutdown(front);
          await shutdown(backend);
          await database(cluster, profile.id, { drop: true });
        }
      }
      if (run.profiles.some((p) => p.status !== "passed"))
        throw Error(run.error || "A starter failed");
      if ((await fingerprint(root, inputs)) !== run.fingerprint)
        throw Error(
          "Sources changed during the campaign; the results do not qualify the current tree",
        );
      run.status = "passed";
    } catch (e) {
      run.status = "failed";
      run.error = e.message;
      console.error("LAB FAILED:", e.message);
    } finally {
      for (const child of children) await shutdown(child);
      const cleanupErrors = [];
      if (cluster)
        for (const p of databases)
          await database(cluster, p, { drop: true }).catch((e) => {
            cleanupErrors.push(e.message);
            run.status = "failed";
            run.error = "Cleanup failed: " + e.message;
          });
      run.cleanup = cleanupErrors.length
        ? "Nettoyage incomplet : " + cleanupErrors.join("; ")
        : cluster
          ? "Applications de test arrêtées et bases jetables supprimées ; les démonstrations sont conservées."
          : "Aucune base de test créée ; échec avant le démarrage des boutiques.";
      run.finished = new Date().toISOString();
      await save();
      const baseline = await readJson(path.join(home, "last-success.json"));
      await pruneRuns(home, [run.id, baseline?.id].filter(Boolean)).catch((e) =>
        console.error("Rétention :", e.message),
      );
      console.log(
        `LAB ${run.status}: http://127.0.0.1:8400/runs/${id}/report.html`,
      );
    }
    return run;
  });
}
