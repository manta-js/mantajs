import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { pruneRuns } from "../retention.mjs";
test("retention keeps reports, latest runs and a protected migration baseline", async () => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), "b2b-lab-prune-"));
  try {
    const ids = [
      "20260101000000000-1",
      "20260102000000000-1",
      "20260103000000000-1",
    ];
    for (const id of ids) {
      const dir = path.join(base, "runs", id);
      await fs.mkdir(path.join(dir, "apps"), { recursive: true });
      await fs.writeFile(
        path.join(dir, "report.json"),
        JSON.stringify({ id, status: "passed" }),
      );
    }
    await pruneRuns(base, [ids[0]], 1);
    assert.ok(await fs.stat(path.join(base, "runs", ids[0], "apps")));
    assert.ok(await fs.stat(path.join(base, "runs", ids[2], "apps")));
    await assert.rejects(fs.stat(path.join(base, "runs", ids[1], "apps")));
    assert.ok(await fs.stat(path.join(base, "runs", ids[1], "report.json")));
  } finally {
    await fs.rm(base, { recursive: true, force: true });
  }
});
