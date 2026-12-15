import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { legacyRouteTarget } from "../src/admin/lib/legacy-route";
test("legacy redirects preserve encoded IDs, filters, pagination and hash", () => {
  assert.equal(legacyRouteTarget("/company-credits/id%2Fpart", "?company_id=c%2B1&offset=20", "#items", "/company-credits", "/b2b/company-credits"), "/b2b/company-credits/id%2Fpart?company_id=c%2B1&offset=20#items");
  assert.equal(legacyRouteTarget("/company-credits", "?q=abc", "#top", "/company-credits", "/b2b/company-credits"), "/b2b/company-credits?q=abc#top");
});
test("only canonical collections export native menu configuration", () => {
  assert.match(readFileSync(new URL("../src/admin/routes/b2b/company-credits/page.tsx", import.meta.url), "utf8"), /export const config/);
  assert.doesNotMatch(readFileSync(new URL("../src/admin/routes/company-credits/page.tsx", import.meta.url), "utf8"), /export const config/);
  assert.doesNotMatch(readFileSync(new URL("../src/admin/routes/company-credits/[id]/page.tsx", import.meta.url), "utf8"), /export const config/);
});
