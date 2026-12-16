import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import test from "node:test";
import { adaptCoreDraftIdentity } from "../build/generation/adapt-core-draft-identity.mts";
import { adaptCoreDraftRuntime } from "../build/generation/adapt-core-draft-runtime.mts";
import { adaptCommercialDraftRuntime } from "../build/generation/adapt-commercial-draft-runtime.mts";
import { adaptNativeDraftItemsSave } from "../build/generation/native-draft-items-save.mts";
const core = fileURLToPath(new URL("../src/admin/commerce/", import.meta.url));
const nativeRoot = fileURLToPath(new URL("../../dashboard/src/", import.meta.url));
const source = await readFile(path.join(core, "draft-source.mjs"), "utf8");
const prefix = source.slice(0, source.search(/^import\s/m));
assert.ok(prefix.startsWith("// Adapted from @medusajs/draft-order 2.23.1 (MIT),"));
const context = path.join(core, "draft-item-editor-context.tsx");

test("Company identity preserves the exact native version/license preamble for later guarded adapters", () => {
  const adapted = adaptCoreDraftIdentity(source, core);
  assert.equal(adapted.slice(0, prefix.length), prefix);
  assert.ok(adapted.indexOf("import { OrderCompanyIdentity") >= prefix.length);
  const saved = adaptNativeDraftItemsSave(adapted, context);
  assert.ok(saved.includes("editors.save(preview.id"));
});
test("the full production Core Draft composition passes every native item-save boundary", () => {
  const output = adaptCoreDraftRuntime(source, nativeRoot, core);
  assert.ok(output.includes("CoreDraftCompanyIdentity"));
  assert.ok(output.includes("editors.save(preview.id"));
  assert.ok(output.includes(prefix));
});
for (const facade of ["quotation", "sales-proposals"]) {
  test(`the full ${facade} production composition preserves its guarded native item-save path`, () => {
    const runtime = fileURLToPath(new URL(`../../${facade}/src/admin/shared/commerce/runtime.tsx`, import.meta.url));
    const output = adaptCommercialDraftRuntime(source, runtime, core, facade === "sales-proposals");
    assert.ok(output.includes("CoreDraftCompanyIdentity"));
    assert.ok(output.includes("editors.save(preview.id"));
    assert.ok(output.includes(prefix));
  });
}
test("Company adaptation never bypasses version or item-section integrity failures", () => {
  const wrongVersion = source.replace("@medusajs/draft-order 2.23.1", "@medusajs/draft-order 2.24.0");
  assert.throws(() => adaptNativeDraftItemsSave(adaptCoreDraftIdentity(wrongVersion, core), context), /Native draft version changed/);
  const changedItems = source.replace("var ItemsForm = ({ preview, currencyCode }) => {", "var ItemsForm = ({ preview, currencyCode }) => {\n// Unreviewed item behavior");
  assert.throws(() => adaptNativeDraftItemsSave(adaptCoreDraftIdentity(changedItems, core), context), /Native draft item forms changed/);
});
