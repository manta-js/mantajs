import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
const root = process.cwd();
const states = JSON.parse(
  await fs.readFile("artifacts/starters/runtimes.json", "utf8"),
);
const launched = [];
for (const state of states) {
  const log = await fs.open(
    path.join(root, "artifacts/starters", state.id + "-runtime.log"),
    "a",
  );
  const child = spawn(
    process.execPath,
    [
      path.join(state.dir, "node_modules/@medusajs/cli/cli.js"),
      "start",
      "--types",
      "--host",
      "127.0.0.1",
      "--port",
      String(state.backendPort),
    ],
    {
      cwd: state.dir,
      detached: true,
      stdio: ["ignore", log.fd, log.fd],
      env: { ...process.env, MEDUSA_DISABLE_TELEMETRY: "true" },
    },
  );
  child.unref();
  await log.close();
  launched.push({ ...state, pid: child.pid });
  const frontLog = await fs.open(
    path.join(root, "artifacts/starters", state.id + "-storefront.log"),
    "a",
  );
  const front = spawn(
    process.execPath,
    [
      path.join(root, "node_modules/vite/bin/vite.js"),
      "--host",
      "127.0.0.1",
      "--port",
      String(state.frontPort),
    ],
    {
      cwd: path.join(state.dir, "storefront"),
      detached: true,
      stdio: ["ignore", frontLog.fd, frontLog.fd],
    },
  );
  front.unref();
  await frontLog.close();
  launched.at(-1).frontPid = front.pid;
  console.log("STARTED", state.id, state.backendPort, state.frontPort);
}
await fs.writeFile(
  "artifacts/starters/running.json",
  JSON.stringify(launched, null, 2),
);
