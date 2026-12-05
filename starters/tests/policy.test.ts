import { test } from "node:test";
import assert from "node:assert/strict";
import { resolvePurchaseMode } from "../shared/backend/src/lib/purchase-mode";
test("private reseller requires an approved company, without personal fallback", () => {
  assert.equal(
    resolvePurchaseMode(
      { private: true, automatic: false },
      [{ id: "a", approved: true }],
      null,
    ),
    "choose",
  );
  assert.equal(
    resolvePurchaseMode({ private: true, automatic: false }, [], null),
    "blocked",
  );
});
test("contractor account is automatically assigned and cannot choose personal", () => {
  assert.equal(
    resolvePurchaseMode(
      { private: false, automatic: true },
      [{ id: "a", approved: true }],
      null,
    ),
    "a",
  );
  assert.equal(
    resolvePurchaseMode(
      { private: false, automatic: true },
      [{ id: "a", approved: false }],
      null,
    ),
    "blocked",
  );
  assert.equal(
    resolvePurchaseMode({ private: false, automatic: true }, [], null),
    "personal",
  );
});
