import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { legacyRouteTarget } from "../src/admin/lib/legacy-route";
import { listCollectionPath, listDetailPath } from "../src/admin/lib/routes";
test("legacy redirects preserve encoded IDs, filters, pagination and hash", () => {
  assert.equal(legacyRouteTarget("/company-lists/id%2Fpart", "?company_id=c%2B1&offset=20", "#items", "/company-lists", "/b2b/company-wishlists"), "/b2b/company-wishlists/id%2Fpart?company_id=c%2B1&offset=20#items");
  assert.equal(legacyRouteTarget("/company-lists", "?q=abc", "#top", "/company-lists", "/b2b/company-wishlists"), "/b2b/company-wishlists?q=abc#top");
  assert.equal(legacyRouteTarget("/product-lists/id%2Fpart", "?company_id=c%2B1&offset=20", "#items", "/product-lists", "/b2b/product-lists"), "/b2b/product-lists/id%2Fpart?company_id=c%2B1&offset=20#items");
  assert.equal(legacyRouteTarget("/product-lists", "?q=abc", "#top", "/product-lists", "/b2b/product-lists"), "/b2b/product-lists?q=abc#top");
});
test("only canonical collections export native menu configuration", () => {
  assert.match(readFileSync(new URL("../src/admin/routes/b2b/company-wishlists/page.tsx", import.meta.url), "utf8"), /export const config/);
  assert.doesNotMatch(readFileSync(new URL("../src/admin/routes/company-lists/page.tsx", import.meta.url), "utf8"), /export const config/);
  assert.doesNotMatch(readFileSync(new URL("../src/admin/routes/company-lists/[id]/page.tsx", import.meta.url), "utf8"), /export const config/);
  assert.match(readFileSync(new URL("../src/admin/routes/b2b/product-lists/page.tsx", import.meta.url), "utf8"), /export const config/);
  assert.doesNotMatch(readFileSync(new URL("../src/admin/routes/product-lists/page.tsx", import.meta.url), "utf8"), /export const config/);
  assert.doesNotMatch(readFileSync(new URL("../src/admin/routes/product-lists/[id]/page.tsx", import.meta.url), "utf8"), /export const config/);
});
test("generic rows choose canonical routes by actual scope while personal lists stay personal", () => {
  assert.equal(listCollectionPath("company"), "/b2b/company-wishlists");
  assert.equal(listDetailPath({ id: "list_a", scope: "template" }), "/b2b/product-lists/list_a");
  assert.equal(listDetailPath({ id: "list_b", scope: "company" }), "/b2b/company-wishlists/list_b");
  assert.equal(listDetailPath({ id: "list_c", scope: "personal" }), "/lists/list_c");
});
