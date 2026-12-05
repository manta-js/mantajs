import fs from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { root, home, inputs, ports } from "./config.mjs";
import { fingerprint, readJson, json } from "./engine.mjs";
import { campaign } from "./runner.mjs";
import { serve } from "./report.mjs";
import { up, down, demoStatus } from "./demos.mjs";
export async function main(args) {
  const [command = "status", id = "all"] = args;
  await fs.mkdir(home, { recursive: true });
  if (command === "run") {
    const r = await campaign();
    process.exitCode = r.status === "passed" ? 0 : 1;
    return;
  }
  if (command === "serve") {
    serve();
    return;
  }
  if (command === "up" || command === "refresh") {
    await up(id, { refresh: command === "refresh" });
    return;
  }
  if (command === "down") {
    await down(id);
    return;
  }
  if (command === "status") {
    const latest = await readJson(path.join(home, "latest.json"));
    console.log(
      latest
        ? `${latest.status} — ${latest.id}\nRapport : http://127.0.0.1:${ports.report}`
        : "Aucune campagne",
    );
    for (const d of await demoStatus())
      console.log(
        d.id,
        d.running ? "en cours" : "arrêté",
        d.url,
        "version",
        d.cohort,
      );
    return;
  }
  if (command === "watch") {
    serve();
    console.log("Surveillance locale des plugins et recettes activée");
    const latest = await readJson(path.join(home, "latest.json"));
    let last = latest?.status === "passed" ? latest.fingerprint : undefined;
    let quitting = false;
    process.once("SIGTERM", () => {
      quitting = true;
    });
    process.once("SIGINT", () => {
      quitting = true;
    });
    while (!quitting) {
      try {
        const current = await fingerprint(root, inputs);
        if (current !== last) {
          await new Promise((r) => setTimeout(r, 1500));
          if ((await fingerprint(root, inputs)) !== current) continue;
          await json(path.join(home, "watch.json"), {
            pid: process.pid,
            status: "running",
            fingerprint: current,
          });
          const result = await campaign();
          last = result.fingerprint;
          await json(path.join(home, "watch.json"), {
            pid: process.pid,
            status: "watching",
            fingerprint: last,
            lastRun: result.id,
          });
        }
      } catch (e) {
        console.error(e.message);
      }
      await new Promise((r) => setTimeout(r, 3000));
    }
    process.exit(0);
  }
  if (command === "install-watch") {
    const dir = path.join(process.env.HOME, ".config/systemd/user");
    await fs.mkdir(dir, { recursive: true });
    const filename = path.join(dir, "b2b-local-lab.service");
    try {
      const current = await fs.readFile(filename, "utf8");
      if (!current.includes("# Managed by MEDUSA-B2B local lab"))
        throw Error(
          "Service file already exists and is not owned by this laboratory",
        );
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
    const nodeDir = path.dirname(process.execPath);
    const npmLocation = spawnSync("which", ["npm"], { encoding: "utf8" });
    if (npmLocation.status)
      throw Error("npm is not available in the installation shell");
    const npmDir = path.dirname(npmLocation.stdout.trim());
    await fs.writeFile(
      filename,
      `# Managed by MEDUSA-B2B local lab\n[Unit]\nDescription=B2B local laboratory watcher and reports\n[Service]\nType=simple\nWorkingDirectory=${root}\nExecStart=${process.execPath} ${path.join(root, "scripts/lab.mjs")} watch\nEnvironment=PATH=${nodeDir}:${npmDir}:/usr/local/bin:/usr/bin:/bin\nRestart=on-failure\nRestartSec=5\nTimeoutStopSec=600\n[Install]\nWantedBy=default.target\n`,
    );
    for (const args of [
      ["--user", "daemon-reload"],
      ["--user", "enable", "--now", "b2b-local-lab.service"],
      ["--user", "restart", "b2b-local-lab.service"],
    ]) {
      const r = spawnSync("systemctl", args, { encoding: "utf8" });
      if (r.status) throw Error(r.stderr);
    }
    console.log(
      "Surveillance activée : systemctl --user status b2b-local-lab.service",
    );
    return;
  }
  if (command === "disable-watch") {
    const r = spawnSync(
      "systemctl",
      ["--user", "disable", "--now", "b2b-local-lab.service"],
      { encoding: "utf8" },
    );
    if (r.status) throw Error(r.stderr);
    return;
  }
  throw Error(
    "Commandes : run | status | serve | up <starter|all> | refresh <starter|all> | down <starter|all> | watch | install-watch | disable-watch",
  );
}
