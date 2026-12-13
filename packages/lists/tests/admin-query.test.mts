import test from "node:test";
import assert from "node:assert/strict";
import { listQuery } from "../src/admin/lib/query";

test("merchant table preserves native search, sort and owner filter in a twenty-row page", () => {
  const query = listQuery(new URLSearchParams("offset=20&q=Summer+list&order=title&scope=template&published=false&company_id=co1&unrelated=secret"));
  assert.deepEqual(Object.fromEntries(query), { limit: "20", offset: "20", q: "Summer list", order: "title", scope: "template", published: "false", company_id: "co1" });
});
test("invalid table pagination cannot create negative, fractional or unbounded offsets", () => {
  for (const offset of ["-20", "NaN", "Infinity", "2.5"]) assert.equal(listQuery(new URLSearchParams({ offset })).get("offset"), "0");
  assert.equal(listQuery(new URLSearchParams("offset=35")).get("offset"), "20");
  assert.equal(listQuery(new URLSearchParams("offset=900000")).get("offset"), "100000");
});
