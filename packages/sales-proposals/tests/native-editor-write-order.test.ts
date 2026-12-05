import assert from "node:assert/strict";
import { test } from "node:test";
import { createNegotiationSdk } from "../src/admin/shared/commerce/sdk";
const response = (revision: number) =>
  new Response(
    JSON.stringify({
      proposition_revision: revision,
      order: { id: "order_1" },
    }),
    { headers: { "content-type": "application/json" } },
  );
const pause = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};
const turn = () => new Promise((resolve) => setTimeout(resolve, 0));
function backend(
  t: any,
  handler: (path: string, init: RequestInit) => Promise<Response>,
) {
  const g = globalThis as any;
  const old = g.__BACKEND_URL__;
  g.__BACKEND_URL__ = "https://admin.example.test";
  t.after(() => {
    if (old === undefined) delete g.__BACKEND_URL__;
    else g.__BACKEND_URL__ = old;
  });
  t.mock.method(
    globalThis,
    "fetch",
    async (input: URL | string, init: RequestInit) =>
      handler(new URL(input).pathname, init),
  );
}
test("rapid Save waits for this editor's in-flight line save and sends its resulting revision", async (t) => {
  const started = pause(),
    release = pause();
  const writes: string[] = [];
  let revision = 4;
  backend(t, async (path, init) => {
    if (init.method !== "POST") return response(revision);
    writes.push(path);
    if (path.endsWith("/items/item/line_1")) {
      started.resolve();
      await release.promise;
      revision = 5;
      return response(revision);
    }
    assert.equal(
      new Headers(init.headers).get("x-b2b-proposition-revision"),
      "5",
    );
    return response(revision);
  });
  const sdk = createNegotiationSdk("offer_a", "order_1");
  await sdk.admin.order.retrieve("order_1");
  const save = sdk.client.fetch(
    "/admin/draft-orders/order_1/edit/items/item/line_1",
    { method: "POST", body: { quantity: 3 } },
  );
  await started.promise;
  const submit = sdk.admin.draftOrder.requestEdit("order_1");
  void submit.catch(() => {});
  try {
    await turn();
    assert.equal(
      writes.length,
      1,
      "The enabled Save action must not race the pending line write",
    );
  } finally {
    release.resolve();
    await Promise.allSettled([save, submit]);
  }
  await submit;
  assert.equal(writes.length, 2);
});
test("a delayed read cannot replace the revision returned by a completed write", async (t) => {
  const started = pause(),
    release = pause();
  let revision = 4,
    slow = false;
  const sent: string[] = [];
  backend(t, async (_path, init) => {
    if (init.method !== "POST") {
      const observed = revision;
      if (slow) {
        slow = false;
        started.resolve();
        await release.promise;
      }
      return response(observed);
    }
    const header = new Headers(init.headers).get("x-b2b-proposition-revision");
    sent.push(header!);
    assert.equal(header, String(revision));
    return response(++revision);
  });
  const sdk = createNegotiationSdk("offer_a", "order_1");
  await sdk.admin.order.retrieve("order_1");
  slow = true;
  const read = sdk.admin.order.retrieve("order_1");
  await started.promise;
  await sdk.admin.draftOrder.beginEdit("order_1");
  release.resolve();
  await read;
  await sdk.admin.draftOrder.requestEdit("order_1");
  assert.deepEqual(sent, ["4", "5"]);
});
test("a failed write is reported once and does not prevent a later explicit action", async (t) => {
  let count = 0;
  backend(t, async (_path, init) => {
    if (init.method !== "POST") return response(4);
    count++;
    if (count === 1)
      return new Response(JSON.stringify({ message: "The edit is invalid" }), {
        status: 400,
        headers: { "content-type": "application/json" },
      });
    return response(4);
  });
  const sdk = createNegotiationSdk("offer_a", "order_1");
  await sdk.admin.order.retrieve("order_1");
  await assert.rejects(
    sdk.admin.draftOrder.beginEdit("order_1"),
    /edit is invalid/,
  );
  assert.equal(count, 1);
  await sdk.admin.draftOrder.requestEdit("order_1");
  assert.equal(count, 2);
});
test("an editor does not delay a different negotiation's writes", async (t) => {
  const started = pause(),
    release = pause();
  let b = false;
  backend(t, async (path, init) => {
    if (init.method !== "POST") return response(4);
    if (path.includes("/offer_a/")) {
      started.resolve();
      await release.promise;
    } else b = true;
    return response(4);
  });
  const a = createNegotiationSdk("offer_a", "order_1"),
    other = createNegotiationSdk("offer_b", "order_1");
  await a.admin.order.retrieve("order_1");
  await other.admin.order.retrieve("order_1");
  const write = a.admin.draftOrder.beginEdit("order_1");
  await started.promise;
  try {
    await other.admin.draftOrder.beginEdit("order_1");
    assert.equal(b, true);
  } finally {
    release.resolve();
    await write;
  }
});

test("a queued Save cannot confirm stale values after the pending line write fails", async (t) => {
  const started = pause(),
    release = pause();
  const sent: string[] = [];
  backend(t, async (path, init) => {
    if (init.method !== "POST") return response(4);
    sent.push(path);
    if (path.endsWith("/items/item/line_1")) {
      started.resolve();
      await release.promise;
      return new Response(JSON.stringify({ message: "Line price rejected" }), {
        status: 400,
        headers: { "content-type": "application/json" },
      });
    }
    return response(4);
  });
  const sdk = createNegotiationSdk("offer_a", "order_1");
  await sdk.admin.order.retrieve("order_1");
  const line = sdk.client.fetch(
    "/admin/draft-orders/order_1/edit/items/item/line_1",
    { method: "POST", body: { unit_price: -1 } },
  );
  void line.catch(() => {});
  await started.promise;
  const save = sdk.admin.draftOrder.requestEdit("order_1");
  const confirm = sdk.admin.draftOrder.confirmEdit("order_1");
  void save.catch(() => {});
  void confirm.catch(() => {});
  release.resolve();
  await assert.rejects(line, /Line price rejected/);
  // Enqueue the explicit recovery before awaiting the older queue descendants.
  const explicit = sdk.admin.draftOrder.requestEdit("order_1");
  const results = await Promise.allSettled([save, confirm, explicit]);
  assert.deepEqual(
    results.map((r) => r.status),
    ["rejected", "rejected", "fulfilled"],
  );
  assert.equal(
    sent.length,
    2,
    "Only the failed line and the later explicit action may dispatch",
  );
});
