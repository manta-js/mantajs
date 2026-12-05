import { test } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import fs from "node:fs/promises";
import path from "node:path";
import { fingerprint, runCommand, withLock, escapeHtml } from "../engine.mjs";
test("fingerprint follows source changes and ignores build output", async () => {
  const d = await fs.mkdtemp(path.join(os.tmpdir(), "b2b-lab-test-"));
  try {
    await fs.writeFile(path.join(d, "a.ts"), "one");
    const a = await fingerprint(d, ["a.ts"]);
    await fs.mkdir(path.join(d, ".medusa"));
    await fs.writeFile(path.join(d, ".medusa", "compiled.js"), "build output");
    assert.equal(await fingerprint(d, ["."]), await fingerprint(d, ["a.ts"]));

    await fs.writeFile(path.join(d, "a.ts"), "two");
    assert.notEqual(await fingerprint(d, ["a.ts"]), a);
  } finally {
    await fs.rm(d, { recursive: true, force: true });
  }
});
test("failed commands fail the campaign and keep diagnostics", async () => {
  const d = await fs.mkdtemp(path.join(os.tmpdir(), "b2b-lab-test-"));
  try {
    await assert.rejects(
      runCommand(
        process.execPath,
        ["-e", 'console.error("broken");process.exit(7)'],
        { cwd: d, log: path.join(d, "log"), timeout: 3000 },
      ),
      /exit 7/,
    );
    assert.match(await fs.readFile(path.join(d, "log"), "utf8"), /broken/);
  } finally {
    await fs.rm(d, { recursive: true, force: true });
  }
});
test("lock prevents two campaigns mutating a test cluster", async () => {
  const d = await fs.mkdtemp(path.join(os.tmpdir(), "b2b-lab-test-"));
  try {
    await withLock(d, async () => {
      await assert.rejects(
        withLock(d, async () => {}),
        /already running/,
      );
    });
    await withLock(d, async () => {});
  } finally {
    await fs.rm(d, { recursive: true, force: true });
  }
});
test("reports escape all diagnostics", () =>
  assert.equal(escapeHtml('<script>&"'), "&lt;script&gt;&amp;&quot;"));
test("commands never inherit another application database or fixture", async () => {
  const d = await fs.mkdtemp(path.join(os.tmpdir(), "b2b-lab-test-"));
  const original = process.env.DATABASE_URL;
  const fixture = process.env.DEMO_FIXTURE_PATH;
  process.env.DATABASE_URL = "postgres://outside/production";
  process.env.DEMO_FIXTURE_PATH = "/outside/fixture";
  try {
    await runCommand(
      process.execPath,
      [
        "-e",
        'require("fs").writeFileSync("env.json",JSON.stringify({db:process.env.DATABASE_URL,fixture:process.env.DEMO_FIXTURE_PATH}))',
      ],
      { cwd: d, log: path.join(d, "log") },
    );
    assert.deepEqual(
      JSON.parse(await fs.readFile(path.join(d, "env.json"), "utf8")),
      {},
    );
  } finally {
    if (original === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = original;
    if (fixture === undefined) delete process.env.DEMO_FIXTURE_PATH;
    else process.env.DEMO_FIXTURE_PATH = fixture;
    await fs.rm(d, { recursive: true, force: true });
  }
});
