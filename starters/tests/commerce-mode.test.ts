import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { initialCommerceMode } from "../shared/backend/src/lib/commerce-mode";

const profiles = JSON.parse(
  readFileSync(path.join(__dirname, "../profiles.json"), "utf8"),
) as { id: string }[];

test("each starter seeds its initial Admin commerce mode", () => {
  assert.deepEqual(
    Object.fromEntries(profiles.map((p) => [p.id, initialCommerceMode(p)])),
    {
      "company-shop": "mixed",
      "reseller-portal": "b2b_only",
      "retail-reseller": "mixed",
      "professional-supplier": "b2b_only",
      "complete-commerce": "mixed",
    },
  );
});

test("an unknown commerce mode is refused instead of defaulting", () => {
  assert.throws(() => initialCommerceMode({ id: "x" }), /commerce_mode/);
  assert.throws(
    () => initialCommerceMode({ id: "x", commerce_mode: "b2c_only" }),
    /commerce_mode/,
  );
});
