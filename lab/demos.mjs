import fs from "node:fs/promises";
import path from "node:path";
import { home } from "./config.mjs";
import {
  exists,
  json,
  readJson,
  withLock,
  launch,
  ready,
  processRecord,
  stopRecord,
  processIdentity,
} from "./engine.mjs";
import { application } from "./runtime.mjs";
import { postgres } from "./postgres.mjs";
export async function demoStatus() {
  const out = [];
  for (const id of await fs.readdir(path.join(home, "demos")).catch(() => [])) {
    const state = await readJson(path.join(home, "demos", id, "state.json"));
    if (!state) continue;
    out.push({
      ...state,
      running:
        (await processIdentity(state.backend?.pid)) ===
          state.backend?.startTime && !!state.backend?.startTime,
    });
  }
  return out;
}
export async function down(id = "all") {
  for (const s of await demoStatus()) {
    if (id !== "all" && id !== s.id) continue;
    await stopRecord(s.frontend);
    await stopRecord(s.backend);
    s.running = false;
    await json(path.join(home, "demos", s.id, "state.json"), s);
    console.log("Arrêté :", s.id, "— données conservées");
  }
}
export async function up(id, { refresh = false } = {}) {
  return withLock(home, async () => {
    const cohort = await readJson(path.join(home, "last-success.json"));
    if (!cohort) throw Error("Exécutez lab run avant de démarrer une boutique");
    const snap = path.join(home, "runs", cohort.id, "snapshot");
    const profiles = await readJson(path.join(snap, "starters/profiles.json"));
    const selected =
      id === "all" ? profiles : profiles.filter((p) => p.id === id);
    if (!selected.length) throw Error("Starter inconnu : " + id);
    const cluster = await postgres("demo");
    for (const p of selected) {
      const stateFile = path.join(home, "demos", p.id, "state.json");
      let state = await readJson(stateFile);
      if (
        state?.backend &&
        (await processIdentity(state.backend.pid)) === state.backend.startTime
      ) {
        if (!refresh) {
          console.log("Déjà démarré :", state.url, "version", state.cohort);
          continue;
        }
        await stopRecord(state.frontend);
        await stopRecord(state.backend);
      }
      const reuse = state && !refresh;
      if (!reuse) {
        const destination = path.join(
          home,
          "demos",
          p.id,
          "instances",
          String(Date.now()),
        );
        const runtime = path.join(home, "demos", p.id, "logs-" + Date.now());
        await fs.mkdir(path.join(runtime, "logs"), { recursive: true });
        const fixture =
          state && (await exists(path.join(state.dir, ".demo.json")))
            ? path.join(state.dir, ".demo.json")
            : null;
        const app = await application(
          snap,
          cohort.nativeRuntime,
          runtime,
          p,
          cohort.packs,
          cluster,
          { fresh: false, demo: true, destination, fixture },
        );
        state = {
          ...app,
          cohort: cohort.id,
          fingerprint: cohort.fingerprint,
          url: `http://127.0.0.1:${app.frontPort}/starters/${p.id}/`,
        };
      }
      const backend = await launch(
        process.execPath,
        [
          path.join(state.cache, "node_modules/@medusajs/cli/cli.js"),
          "start",
          "--types",
          "--host",
          "127.0.0.1",
          "--port",
          String(state.backendPort),
        ],
        { cwd: state.dir, log: path.join(state.dir, "backend.log") },
      );
      state.backend = await processRecord(backend);
      try {
        await ready(`http://127.0.0.1:${state.backendPort}/health`, backend);
        const frontend = await launch(
          process.execPath,
          [
            path.join(state.cache, "node_modules/vite/bin/vite.js"),
            "--host",
            "127.0.0.1",
            "--port",
            String(state.frontPort),
          ],
          {
            cwd: path.join(state.dir, "storefront"),
            log: path.join(state.dir, "frontend.log"),
          },
        );
        state.frontend = await processRecord(frontend);
        await ready(state.url, frontend);
        await json(stateFile, state);
        console.log(p.id, ":", state.url, "— version", state.cohort);
      } catch (e) {
        await stopRecord(state.backend);
        await stopRecord(state.frontend);
        throw e;
      }
    }
  });
}
