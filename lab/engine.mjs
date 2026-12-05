import fs from "node:fs/promises";
import path from "node:path";
import net from "node:net";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { ignored } from "./config.mjs";
export const exists = async (p) => !!(await fs.stat(p).catch(() => null));
export const readJson = async (p, fallback = null) =>
  JSON.parse(
    await fs.readFile(p, "utf8").catch(() => JSON.stringify(fallback)),
  );
export async function json(p, value) {
  await fs.mkdir(path.dirname(p), { recursive: true });
  const tmp = p + "." + process.pid + ".tmp";
  await fs.writeFile(tmp, JSON.stringify(value, null, 2) + "\n", {
    mode: 0o600,
  });
  await fs.rename(tmp, p);
}
export const escapeHtml = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export async function sourceFiles(root, inputs) {
  const files = [];
  async function walk(relative) {
    const full = path.join(root, relative);
    const stat = await fs.lstat(full).catch(() => null);
    if (!stat) return;
    if (stat.isSymbolicLink()) return;
    if (stat.isDirectory()) {
      for (const name of (await fs.readdir(full)).sort()) {
        if (
          ignored.has(name) ||
          name.startsWith(".env") ||
          name === ".demo.json"
        )
          continue;
        await walk(path.join(relative, name));
      }
    } else if (stat.isFile()) files.push(relative);
  }
  for (const input of inputs) await walk(input);
  return [...new Set(files)].sort();
}
export async function fingerprint(root, inputs) {
  const h = createHash("sha256");
  for (const file of await sourceFiles(root, inputs)) {
    h.update(file);
    h.update("\0");
    h.update(await fs.readFile(path.join(root, file)));
    h.update("\0");
  }
  return h.digest("hex");
}
export async function snapshot(root, destination, inputs) {
  for (const file of await sourceFiles(root, inputs)) {
    const dest = path.join(destination, file);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.copyFile(path.join(root, file), dest);
  }
}
export function launch(executable, args, { cwd, env = {}, log }) {
  return fs.open(log, "a", 0o600).then(async (f) => {
    const child = spawn(executable, args, {
      cwd,
      env: {
        ...process.env,
        DATABASE_URL: undefined,
        JWT_SECRET: undefined,
        COOKIE_SECRET: undefined,
        DEMO_FIXTURE_PATH: undefined,
        ...env,
      },
      detached: true,
      stdio: ["ignore", f.fd, f.fd],
    });
    child.unref();
    child.labRecord = await processRecord(child);
    await f.close();
    return child;
  });
}
export function stop(child) {
  if (!child) return;
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {}
  const timer = setTimeout(() => {
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {}
  }, 3000);
  timer.unref();
}
export async function runCommand(
  executable,
  args,
  { cwd, env = {}, log, timeout = 600000 },
) {
  await fs.mkdir(path.dirname(log), { recursive: true });
  const f = await fs.open(log, "a", 0o600);
  await f.write(`\n$ ${path.basename(executable)} ${args.join(" ")}\n`);
  const child = spawn(executable, args, {
    cwd,
    env: {
      ...process.env,
      DATABASE_URL: undefined,
      JWT_SECRET: undefined,
      COOKIE_SECRET: undefined,
      DEMO_FIXTURE_PATH: undefined,
      ...env,
    },
    detached: true,
    stdio: ["ignore", f.fd, f.fd],
  });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    stop(child);
  }, timeout);
  try {
    const code = await new Promise((resolve, reject) => {
      child.once("error", reject);
      child.once("exit", resolve);
    });
    if (code !== 0 || timedOut)
      throw Error(
        `${path.basename(executable)} ${timedOut ? "timed out" : `exit ${code}`} — ${log}`,
      );
  } finally {
    clearTimeout(timer);
    await f.close();
  }
}
export async function withLock(base, action) {
  await fs.mkdir(base, { recursive: true });
  const lock = path.join(base, "lock");
  try {
    await fs.mkdir(lock);
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
    let owner = await readJson(path.join(lock, "owner.json"));
    if (!owner) {
      await new Promise((r) => setTimeout(r, 100));
      owner = await readJson(path.join(lock, "owner.json"));
    }
    if (!owner?.pid)
      throw Error(
        "Laboratory lock has no owner; inspect it before clearing it",
      );
    let alive = true;
    try {
      process.kill(owner.pid, 0);
    } catch (e) {
      alive = e.code !== "ESRCH";
    }
    if (alive) throw Error("A laboratory campaign is already running");
    await fs.rm(lock, { recursive: true });
    return withLock(base, action);
  }
  await json(path.join(lock, "owner.json"), {
    pid: process.pid,
    started: new Date().toISOString(),
  });
  try {
    return await action();
  } finally {
    await fs.rm(lock, { recursive: true, force: true });
  }
}
export async function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.on("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const p = s.address().port;
      s.close(() => resolve(p));
    });
  });
}
export async function ready(url, child, timeout = 90000) {
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    if (child?.exitCode !== null && child?.exitCode !== undefined)
      throw Error("Application exited before readiness");
    try {
      if ((await fetch(url, { signal: AbortSignal.timeout(1500) })).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw Error("Readiness timeout: " + url);
}
export async function processIdentity(pid) {
  try {
    const s = await fs.readFile(`/proc/${pid}/stat`, "utf8");
    return s.slice(s.lastIndexOf(")") + 2).split(" ")[19];
  } catch {
    return null;
  }
}
export async function processRecord(child) {
  return { pid: child.pid, startTime: await processIdentity(child.pid) };
}
export async function stopRecord(record) {
  if (
    !record?.startTime ||
    (await processIdentity(record.pid)) !== record.startTime
  )
    return;
  try {
    process.kill(-record.pid, "SIGTERM");
  } catch {}
  for (let n = 0; n < 30; n++) {
    if ((await processIdentity(record.pid)) !== record.startTime) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  if ((await processIdentity(record.pid)) === record.startTime) {
    try {
      process.kill(-record.pid, "SIGKILL");
    } catch {}
  }
}

export async function shutdown(child) {
  if (child?.labRecord) await stopRecord(child.labRecord);
  else stop(child);
}
