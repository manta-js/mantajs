import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";

test("native product seed indexes variant SKUs as weighted searchable identities", async () => {
  // defineSearchIndex registers at application load; supply its registration sink.
  const previous = (globalThis as any).MedusaModule;
  (globalThis as any).MedusaModule = { setSearchIndex() {} };
  try {
    const { default: index } = await import("../../create-manta-app/application/apps/backend/src/search/product.ts");
    const resolved = index as any;
    assert.deepEqual(resolved.fields.sku.searchable, { weight: 3 });
    const calls: any[] = [];
    const context = {
      index: resolved,
      container: { query: { graph: async (input: any) => {
        calls.push(input);
        if (input.fields.includes("variants.sku")) return { data: [{ id: "prod_1", title: "Glove", status: "published", variants: [{ sku: " GLOVE-42 " }, { sku: "GLOVE-42" }, null, { sku: "" }, { sku: "GLOVE-43" }] }] };
        return { data: [] };
      } } },
    };
    const batches = [];
    for await (const batch of resolved.seed(context)) batches.push(batch);
    assert.ok(calls[0].fields.includes("variants.sku"));
    assert.deepEqual(batches[0][0].documents[0].sku, ["GLOVE-42", "GLOVE-43"]);
    assert.ok(resolved.events.includes("product-variant.updated"));
  } finally {
    (globalThis as any).MedusaModule = previous;
  }
});
