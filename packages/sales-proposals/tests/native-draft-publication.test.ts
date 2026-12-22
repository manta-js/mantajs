import assert from "node:assert/strict";
import { test } from "node:test";
import { publishObservedDraft } from "../src/admin/shared/lib/draft-publication";

test("sharing an existing preparation sends only the revision and draft version observed by the merchant", async (t) => {
  const calls: { path: string; body: unknown }[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (path: string, init: RequestInit) => {
      calls.push({ path, body: JSON.parse(String(init.body)) });
      return new Response(
        JSON.stringify({ sales_proposal: { id: "proposal_a" } }),
        { headers: { "content-type": "application/json" } },
      );
    },
  );
  await publishObservedDraft("order_a", {
    draft_version: 7,
    sales_proposal: { id: "proposal_a", revision: 3, status: "draft" },
  });
  assert.deepEqual(calls, [
    {
      path: "/admin/b2b/sales-proposals",
      body: { draft_order_id: "order_a", draft_version: 7, revision: 3 },
    },
  ]);
});
test("first sharing uses the observed native version without inventing a module revision", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async (_path: string, init: RequestInit) => {
      assert.deepEqual(JSON.parse(String(init.body)), { draft_order_id: "order_a", draft_version: 2 });
      return new Response(
        JSON.stringify({ sales_proposal: { id: "new_proposal" } }),
        { headers: { "content-type": "application/json" } },
      );
    },
  );
  await publishObservedDraft("order_a", {
    draft_version: 2,
    sales_proposal: null,
  });
});
test("a publication conflict never fetches a fresh revision or retries its publication implicitly", async (t) => {
  let calls = 0;
  t.mock.method(
    globalThis,
    "fetch",
    async (_path: string, init: RequestInit) => {
      calls++;
      assert.equal(init.method, "POST");
      return new Response(
        JSON.stringify({ message: "Draft version changed" }),
        { status: 409, headers: { "content-type": "application/json" } },
      );
    },
  );
  await assert.rejects(
    publishObservedDraft("order_a", {
      draft_version: 2,
      sales_proposal: { id: "proposal_a", revision: 3, status: "draft" },
    }),
    /Draft version changed/,
  );
  assert.equal(calls, 1);
});
test("a draft that has not loaded cannot be published", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw new Error("Unexpected request");
  });
  await assert.rejects(
    publishObservedDraft("order_a", null as any),
    /Reload the draft/,
  );
  await assert.rejects(
    publishObservedDraft("order_a", {
      draft_version: 1,
      sales_proposal: { id: "proposal_a", revision: NaN, status: "draft" },
    }),
    /Reload the draft/,
  );
  assert.equal(fetch.mock.callCount(), 0);
});
