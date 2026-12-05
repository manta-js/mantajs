import fs from "node:fs/promises";
import path from "node:path";
import { readJson } from "./engine.mjs";
export async function pruneRuns(base, protectedIds = [], retain = 3) {
  const runs = path.join(base, "runs");
  const names = (await fs.readdir(runs).catch(() => []))
    .filter((n) => /^\d{17}-\d+$/.test(n))
    .sort()
    .reverse();
  const keep = new Set([...protectedIds, ...names.slice(0, retain)]);
  const pruned = [];
  for (const id of names) {
    if (keep.has(id)) continue;
    const dir = path.join(runs, id);
    if ((await fs.lstat(dir)).isSymbolicLink()) continue;
    const report = await readJson(path.join(dir, "report.json"));
    if (report?.id !== id || !["passed", "failed"].includes(report.status))
      continue;
    for (const name of ["snapshot", "apps", "upgrade-apps"]) {
      const file = path.join(dir, name);
      const stat = await fs.lstat(file).catch(() => null);
      if (stat && !stat.isSymbolicLink())
        await fs.rm(file, { recursive: true, force: true });
    }
    pruned.push(id);
  }
  return pruned;
}
