import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const app = path.join(root, "apps/demo-backend");
process.loadEnvFile(path.join(app, ".env"));
const child = spawn(
  process.execPath,
  [
    path.join(root, "node_modules/@medusajs/cli/cli.js"),
    "start",
    "--port",
    process.env.PORT || "9101",
    "--host",
    "127.0.0.1",
  ],
  {
    cwd: path.join(app, ".medusa/server"),
    stdio: "inherit",
    env: { ...process.env, DEMO_FIXTURE_PATH: path.join(app, ".demo.json") },
  },
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => child.kill(signal));
child.on("exit", (code, signal) => {
  process.exitCode = code ?? (signal ? 1 : 0);
});
