import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
const states = JSON.parse(
  await fs.readFile("artifacts/starters/running.json", "utf8"),
);
async function run(cmd, args, cwd, log) {
  const f = await fs.open(log, "w");
  const p = spawn(cmd, args, { cwd, stdio: ["ignore", f.fd, f.fd] });
  const code = await new Promise((r) => p.on("exit", r));
  await f.close();
  if (code) throw Error(cmd + " failed: " + log);
}
for (const s of states) {
  try {
    process.kill(-s.pid, "SIGTERM");
  } catch {}
  try {
    process.kill(-s.frontPid, "SIGTERM");
  } catch {}
  const modules = path.join(s.dir, "node_modules");
  const stat = await fs.lstat(modules);
  if (stat.isSymbolicLink()) await fs.unlink(modules);
  else if (!process.env.STARTER_REINSTALL) continue;
  await run(
    "npm",
    [
      "install",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      "--workspaces=false",
    ],
    s.dir,
    `artifacts/starters/${s.id}-install.log`,
  );
  console.log("INSTALLED standalone dependencies:", s.id);
}
