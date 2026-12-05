import assert from "node:assert/strict";
import { test } from "node:test";
import { createNegotiationSdk } from "../src/admin/shared/commerce/sdk";

test("native SDK sends the revision returned by its own editor, without cross-company state", async (t) => {
  const env = globalThis as any;
  const previous = env.__BACKEND_URL__;
  env.__BACKEND_URL__ = "https://admin.example.test";
  const writes: { path: string; revision: string | null }[] = [];
  const revisions = { proposal_a: 4, proposal_b: 19 };
  t.mock.method(
    globalThis,
    "fetch",
    async (input: URL | string, init: RequestInit) => {
      const path = new URL(input).pathname;
      const owner = path.includes("/proposal_a/") ? "proposal_a" : "proposal_b";
      if (init.method === "POST") {
        writes.push({
          path,
          revision: new Headers(init.headers).get("x-b2b-proposition-revision"),
        });
        assert.equal(writes.at(-1)!.revision, String(revisions[owner]));
        revisions[owner]++;
      }
      return new Response(
        JSON.stringify({
          order: { id: "order_1" },
          proposition_revision: revisions[owner],
        }),
        { headers: { "content-type": "application/json" } },
      );
    },
  );
  try {
    const a = createNegotiationSdk("proposal_a", "order_1");
    const b = createNegotiationSdk("proposal_b", "order_1");
    await a.admin.order.retrieve("order_1");
    await b.admin.order.retrieve("order_1");
    await a.admin.draftOrder.beginEdit("order_1");
    await b.admin.draftOrder.beginEdit("order_1");
    await a.admin.draftOrder.requestEdit("order_1");
    assert.deepEqual(
      writes.map((write) => write.revision),
      ["4", "19", "5"],
    );
    assert.ok(
      writes.every((write) =>
        write.path.includes("/native/draft-orders/order_1/edit"),
      ),
    );
  } finally {
    if (previous === undefined) delete env.__BACKEND_URL__;
    else env.__BACKEND_URL__ = previous;
  }
});
