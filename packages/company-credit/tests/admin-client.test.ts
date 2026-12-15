import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@medusajs/js-sdk";
import { creditApi } from "../src/admin/lib/client";

function adminWindow(t: TestContext, client?: Client) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: client ? { __sdk: { client } } : {},
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
  });
}

test("credit settings use the real SDK client receiver, payload and session authentication", async (t) => {
  const client = new Client({ baseUrl: "https://medusa.example.test", auth: { type: "session" } });
  adminWindow(t, client);
  const payload = { enabled: false };
  const transport = t.mock.method(globalThis, "fetch", async (input: Parameters<typeof globalThis.fetch>[0], init?: Parameters<typeof globalThis.fetch>[1]) => {
    assert.equal(String(input), "https://medusa.example.test/admin/company-credit/settings");
    assert.equal(init?.method, "POST");
    assert.equal(init?.credentials, "include");
    assert.equal(new Headers(init?.headers).get("content-type"), "application/json");
    assert.equal(init?.body, JSON.stringify(payload));
    return Response.json({ settings: payload });
  });

  assert.deepEqual(await creditApi("/admin/company-credit/settings", "POST", payload), { settings: payload });
  assert.equal(transport.mock.callCount(), 1);
});

test("SDK HTTP errors keep their status and message without retrying through fallback", async (t) => {
  adminWindow(t, new Client({ baseUrl: "https://medusa.example.test", auth: { type: "session" } }));
  const transport = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ message: "Credit settings permission denied" }, { status: 403 }),
  );

  await assert.rejects(creditApi("/admin/company-credit/settings"), {
    message: "Credit settings permission denied",
    status: 403,
  });
  assert.equal(transport.mock.callCount(), 1);
});

test("missing SDK falls back to JSON fetch with the merchant session included", async (t) => {
  adminWindow(t);
  const payload = { enabled: true };
  const transport = t.mock.method(globalThis, "fetch", async (input: Parameters<typeof globalThis.fetch>[0], init?: Parameters<typeof globalThis.fetch>[1]) => {
    assert.equal(input, "/admin/company-credit/settings");
    assert.equal(init?.method, "POST");
    assert.equal(init?.credentials, "include");
    assert.equal(new Headers(init?.headers).get("content-type"), "application/json");
    assert.equal(init?.body, JSON.stringify(payload));
    return Response.json({ settings: payload });
  });

  assert.deepEqual(await creditApi("/admin/company-credit/settings", "POST", payload), { settings: payload });
  assert.equal(transport.mock.callCount(), 1);
});

test("session fallback accepts a 204 response without trying to decode JSON", async (t) => {
  adminWindow(t);
  t.mock.method(globalThis, "fetch", async (_input: Parameters<typeof globalThis.fetch>[0], init?: Parameters<typeof globalThis.fetch>[1]) => {
    assert.equal(init?.method, "GET");
    assert.equal(init?.credentials, "include");
    assert.equal(init?.body, undefined);
    return new Response(null, { status: 204 });
  });

  assert.deepEqual(await creditApi("/admin/company-credit/settings"), {});
});

for (const [body, message] of [
  [{ message: "Merchant authentication required" }, "Merchant authentication required"],
  [{ message: "" }, "Request failed (401)"],
] as const) {
  test(`session fallback preserves HTTP errors: ${message}`, async (t) => {
    adminWindow(t);
    t.mock.method(globalThis, "fetch", async () => Response.json(body, { status: 401 }));

    await assert.rejects(creditApi("/admin/company-credit/settings"), { message });
  });
}

for (const status of [409, 503]) {
  test(`fallback preserves HTTP ${status} so recovery never confuses refusal with uncertain outcome`, async t => {
    adminWindow(t);
    t.mock.method(globalThis, "fetch", async () => Response.json({ message: "Native response" }, { status }));
    await assert.rejects(creditApi("/admin/company-credits/account/transactions", "POST", { amount: 1 }), { message: "Native response", status });
  });
}
