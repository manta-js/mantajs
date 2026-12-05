import assert from "node:assert/strict";
import { test } from "node:test";
import { api } from "../src/admin/shared/lib/api";

const html =
  "<!DOCTYPE html><html><body>Cannot GET /admin/b2b/sales-representative-context</body></html>";

test("an absent optional sales endpoint retains its real 404 even when Express returns HTML", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(html, {
        status: 404,
        headers: { "content-type": "text/html" },
      }),
  );
  await assert.rejects(
    api("/admin/b2b/sales-representative-context"),
    (error: unknown) => {
      assert.ok(error instanceof Error && "status" in error);
      assert.equal(error.status, 404);
      assert.doesNotMatch(error.message, /Unexpected token|DOCTYPE/);
      return true;
    },
  );
});
for (const status of [401, 403, 500]) {
  test(`non-JSON HTTP ${status} remains an error with its actual status`, async (t) => {
    t.mock.method(
      globalThis,
      "fetch",
      async () =>
        new Response(html, {
          status,
          headers: { "content-type": "text/html" },
        }),
    );
    await assert.rejects(
      api("/admin/b2b/sales-representative-context"),
      (error: unknown) => {
        assert.ok(error instanceof Error && "status" in error);
        assert.equal(error.status, status);
        assert.notEqual(
          error.status,
          404,
          "Authentication and server failures must not become an optional absence",
        );
        return true;
      },
    );
  });
}
test("a successful HTML fallback is rejected instead of becoming valid resource data", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(html, { headers: { "content-type": "text/html" } }),
  );
  await assert.rejects(api("/admin/b2b/quote-requests"), (error: unknown) => {
    assert.ok(error instanceof Error && "status" in error);
    assert.equal(error.status, 200);
    assert.match(error.message, /JSON/);
    return true;
  });
});
test("malformed JSON in a successful response remains an error with its HTTP status", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response("{broken", {
        headers: { "content-type": "application/json" },
      }),
  );
  await assert.rejects(api("/admin/b2b/quote-requests"), (error: unknown) => {
    assert.ok(error instanceof Error && "status" in error);
    assert.equal(error.status, 200);
    assert.match(error.message, /JSON/);
    return true;
  });
});
test("a normal JSON response and a 204 response keep the existing API contract", async (t) => {
  const fetch = t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(JSON.stringify({ quote_requests: [] }), {
        headers: { "content-type": "application/json" },
      }),
  );
  assert.deepEqual(await api("/admin/b2b/quote-requests"), {
    quote_requests: [],
  });
  fetch.mock.mockImplementation(
    async () => new Response(null, { status: 204 }),
  );
  assert.deepEqual(await api("/admin/b2b/example", "DELETE"), {});
});
test("structured backend error messages still preserve their actual status", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(JSON.stringify({ message: "Native permission denied" }), {
        status: 403,
        headers: { "content-type": "application/json" },
      }),
  );
  await assert.rejects(api("/admin/b2b/quote-requests"), (error: unknown) => {
    assert.ok(error instanceof Error && "status" in error);
    assert.equal(error.status, 403);
    assert.equal(error.message, "Native permission denied");
    return true;
  });
});

test("an empty structured error cannot hide an authentication or server failure", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(JSON.stringify({ message: "" }), {
        status: 500,
        headers: { "content-type": "application/json" },
      }),
  );
  await assert.rejects(
    api("/admin/b2b/sales-representative-context"),
    (error: unknown) => {
      assert.ok(error instanceof Error && "status" in error);
      assert.equal(error.status, 500);
      assert.match(error.message, /500/);
      return true;
    },
  );
});
