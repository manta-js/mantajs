import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
const states = JSON.parse(
  await fs.readFile("artifacts/starters/running.json", "utf8"),
);
for (const s of states) {
  if (s.id === "professional-supplier") continue;
  const log = await fs.open(`artifacts/starters/${s.id}-runtime.log`, "a");
  const child = spawn(
    process.execPath,
    [
      path.join(s.dir, "node_modules/@medusajs/cli/cli.js"),
      "start",
      "--types",
      "--host",
      "127.0.0.1",
      "--port",
      String(s.backendPort),
    ],
    { cwd: s.dir, detached: true, stdio: ["ignore", log.fd, log.fd] },
  );
  child.unref();
  s.pid = child.pid;
  await log.close();
  for (let n = 0; n < 100; n++) {
    try {
      if ((await fetch("http://127.0.0.1:" + s.backendPort + "/health")).ok)
        break;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  const browser = spawn(
    process.execPath,
    ["scripts/verify-b2b-starters-browser.mjs"],
    { stdio: "inherit", env: { ...process.env, STARTER_ID: s.id } },
  );
  const code = await new Promise((r) => browser.on("exit", r));
  if (code) throw Error("Browser failed: " + s.id);
  process.kill(-child.pid, "SIGTERM");
}
await fs.writeFile(
  "artifacts/starters/running.json",
  JSON.stringify(states, null, 2),
);
