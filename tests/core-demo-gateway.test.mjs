import assert from "node:assert/strict";
import { test } from "node:test";
import http from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { randomBytes } from "node:crypto";

test("preview gateway keeps all proxy paths on its configured backend", async () => {
  const requests = [];
  const backend = http.createServer((req, res) => {
    requests.push(req.url);
    res.end("fixture backend");
  });
  const sentinel = http.createServer((_req, res) => {
    res.end("unexpected target");
    assert.fail("proxy escaped its configured backend");
  });
  backend.listen(0, "127.0.0.1");
  sentinel.listen(0, "127.0.0.1");
  await Promise.all([once(backend, "listening"), once(sentinel, "listening")]);
  const portProbe = http.createServer();
  portProbe.listen(0, "127.0.0.1");
  await once(portProbe, "listening");
  const port = portProbe.address().port;
  await new Promise((resolve) => portProbe.close(resolve));
  const password = randomBytes(16).toString("hex");
  const child = spawn(process.execPath, ["scripts/serve-core-demo.mjs"], {
    env: {
      ...process.env,
      DEMO_PREVIEW_PORT: String(port),
      DEMO_BACKEND_URL: `http://127.0.0.1:${backend.address().port}`,
      DEMO_PREVIEW_PASSWORD: password,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  try {
    await Promise.race([
      once(child.stdout, "data"),
      new Promise((_, reject) => {
        const timer = setTimeout(
          () => reject(Error("gateway startup timeout")),
          10000,
        );
        timer.unref();
      }),
    ]);
    const base = `http://127.0.0.1:${port}`;
    assert.equal((await fetch(base + "/api/health")).status, 401);
    const headers = {
      authorization:
        "Basic " + Buffer.from(`demo:${password}`).toString("base64"),
    };
    for (const path of [
      "/api/health",
      `/api//127.0.0.1:${sentinel.address().port}/escape`,
      `/api/%2f%2f127.0.0.1:${sentinel.address().port}/encoded`,
    ]) {
      const response = await fetch(base + path, { headers });
      assert.equal(response.status, 200);
      assert.equal(await response.text(), "fixture backend");
    }
    assert.equal(requests.length, 3);
    assert.equal(requests[0], "/health");
    assert.match(requests[1], /^\/\/127\.0\.0\.1:/);
  } finally {
    const exited = once(child, "exit");
    child.kill("SIGTERM");
    await exited;
    await Promise.all([
      new Promise((resolve) => backend.close(resolve)),
      new Promise((resolve) => sentinel.close(resolve)),
    ]);
  }
});
