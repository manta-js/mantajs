import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
// Repository-only contract. Each published plugin keeps its own runtime; these
// physical source copies must not drift between the two independent facades.
for (const file of ["components/negotiation-detail.tsx", "components/negotiation-list.tsx", "components/payment-status.tsx", "components/proposal-document.tsx", "components/table.tsx", "lib/status-color.ts"]) {
  test(`quotation and sales proposals share the native presentation source: ${file}`, () => {
    assert.deepEqual(readFileSync(new URL("../src/admin/shared/" + file, import.meta.url)), readFileSync(new URL("../../sales-proposals/src/admin/shared/" + file, import.meta.url)));
  });
}
