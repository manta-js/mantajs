import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const episode = path.join(root, "artifacts/consignment-demo"),
  app = path.join(root, "artifacts/consignment-consumer");
const r = JSON.parse(
  await readFile(path.join(episode, ".private/runtime.json"), "utf8"),
);
assert.equal(r.project_root, root);
assert.equal(
  new URL(r.database_url).pathname,
  "/medusa_b2b_consignment_import",
);
const child = spawn(
  process.execPath,
  [
    path.join(app, "node_modules/@medusajs/cli/cli.js"),
    "start",
    "--host",
    "127.0.0.1",
    "--port",
    "9115",
  ],
  {
    cwd: path.join(app, ".medusa/server"),
    env: {
      ...process.env,
      DATABASE_URL: r.database_url,
      JWT_SECRET: r.jwt_secret,
      COOKIE_SECRET: r.cookie_secret,
      CONSIGNMENT_ARTIFACT_ROOT: episode,
      MEDUSA_DISABLE_TELEMETRY: "true",
    },
    stdio: "inherit",
  },
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => child.kill(signal));
child.on("exit", (code) => (process.exitCode = code ?? 1));
