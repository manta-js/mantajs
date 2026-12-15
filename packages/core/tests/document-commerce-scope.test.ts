import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import { RawQueryFragment } from "@medusajs/framework/mikro-orm/core";
import { documentJobScopeFilter, assertDocumentJobScope } from "../src/lib/document-commerce-scope";

test("document commerce scopes classify trusted server namespaces and durable order attribution", () => {
  for (const segment of ["personal", "company"] as const) {
    const filter = documentJobScopeFilter({} as any, segment);
    const fragment = RawQueryFragment.getKnownFragment(Object.keys(filter)[0], false)!;
    assert.match(fragment.sql, /company:%/);
    assert.match(fragment.sql, /demo:company:%/);
    assert.match(fragment.sql, /demo:order:%/);
    assert.match(fragment.sql, /b2b_order_context/);
    assert.match(fragment.sql, /b2b_order_placement/);
    assert.match(fragment.sql, /substring/);
    assert.doesNotMatch(fragment.sql, /source_ref|tags|input/);
  }
});
test("details use the same storage scope and hide missing or opposite documents", async () => {
  let captured: any;
  const scope = { resolve: () => ({ listDocumentJobs: async (filters: any, config: any) => { captured = { filters, config }; return []; } }) } as any;
  await assert.rejects(assertDocumentJobScope(scope, "djob_other", "personal"), /Document not found/);
  assert.equal(captured.filters.id, "djob_other");
  assert.equal(captured.config.take, 1);
  assert.ok(Object.keys(captured.filters).length > 1);
});
