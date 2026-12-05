import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir, open, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
const root = process.cwd(),
  out = path.join(root, "artifacts/b2b-core-v2");
await mkdir(out, { recursive: true });
const statePath = path.join(out, "preview-state.json");
const password = randomBytes(12).toString("base64url");
async function launch(executable, args, log, env = {}) {
  const file = await open(path.join(out, log), "a", 0o600);
  const child = spawn(executable, args, {
    cwd: root,
    detached: true,
    stdio: ["ignore", file.fd, file.fd],
    env: { ...process.env, ...env },
  });
  child.unref();
  await file.close();
  return child.pid;
}
const gatewayPid = await launch(
  process.execPath,
  ["scripts/serve-core-demo.mjs"],
  "preview-gateway.log",
  { DEMO_PREVIEW_PASSWORD: password },
);
const tunnelPid = await launch(
  "/home/olivier/.local/bin/cloudflared",
  ["tunnel", "--url", "http://127.0.0.1:8201", "--no-autoupdate"],
  "preview-tunnel.log",
);
const state = {
  username: "demo",
  password,
  gatewayPid,
  tunnelPid,
  url: null,
  backend: "http://127.0.0.1:9102",
  created_at: new Date().toISOString(),
};
await writeFile(statePath, JSON.stringify(state, null, 2), { mode: 0o600 });
for (let attempt = 0; attempt < 100; attempt++) {
  const log = await readFile(
    path.join(out, "preview-tunnel.log"),
    "utf8",
  ).catch(() => "");
  const urls = [...log.matchAll(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/g)];
  if (urls.length) {
    state.url = urls.at(-1)[0];
    await writeFile(statePath, JSON.stringify(state, null, 2), { mode: 0o600 });
    console.log("Core demo preview available:", state.url);
    process.exit(0);
  }
  await new Promise((resolve) => setTimeout(resolve, 300));
}
throw new Error(
  "Tunnel URL not ready. Processes and state retained; inspect preview-tunnel.log.",
);
