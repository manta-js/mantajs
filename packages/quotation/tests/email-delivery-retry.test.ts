import assert from "node:assert/strict";
import { test } from "node:test";
import { requestEmailDelivery } from "../src/admin/shared/lib/delivery-request";

test("a persisted ambiguous email attempt survives reload and HTTP failures until acknowledgement", async (t) => {
  const path =
    "/admin/b2b/companies/c/propositions/persisted/delivery-requests";
  const scope = `manta:offer-email:${path}:7`;
  const persisted = "captured-request-before-reload";
  const values = new Map([[scope, persisted]]);
  const previous = Object.getOwnPropertyDescriptor(
    globalThis,
    "sessionStorage",
  );
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    },
  });
  t.after(() =>
    previous
      ? Object.defineProperty(globalThis, "sessionStorage", previous)
      : delete (globalThis as any).sessionStorage,
  );
  let status = 500;
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (_path: any, init: RequestInit) => {
    calls.push(new Headers(init.headers).get("idempotency-key")!);
    assert.deepEqual(JSON.parse(String(init.body)), {
      revision: 7,
      channel: "email",
    });
    return new Response(
      JSON.stringify({ message: "Temporary response failure" }),
      { status, headers: { "content-type": "application/json" } },
    );
  });
  await assert.rejects(
    requestEmailDelivery(path, 7),
    /Temporary response failure/,
  );
  assert.equal(values.get(scope), persisted);
  status = 202;
  await requestEmailDelivery(path, 7);
  assert.deepEqual(calls, [persisted, persisted]);
  assert.equal(values.has(scope), false);
});
