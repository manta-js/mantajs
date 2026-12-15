import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire, Module } from "node:module";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

// Exercise the installed native discovery implementation, including its Babel
// visitor, rather than duplicating its export-detection rules in this test.
const require = createRequire(process.env.MEDUSA_ADMIN_DISCOVERY_ANCHOR || import.meta.url);
const entry = require.resolve("@medusajs/admin-vite-plugin");
const discovery = new Module(entry);
discovery.filename = entry;
discovery.paths = Module._nodeModulePaths(dirname(entry));
discovery._compile(readFileSync(entry, "utf8") + "\nmodule.exports.discoverRouteForTest = parseFile5;", entry);
for (const collection of ["company-wishlists", "product-lists"]) {
  test(`native Admin discovers ${collection} loader and breadcrumb`, async () => {
    const file = fileURLToPath(new URL(`../src/admin/routes/b2b/${collection}/[id]/page.tsx`, import.meta.url));
    const result = await discovery.exports.discoverRouteForTest(file, 0);
    assert.ok(result, "Native route discovery accepts the route");
    assert.equal(result.route.loader, "loader0", "Native router must call the detail loader");
    assert.equal(result.route.handle, "handle0", "Native router must receive the breadcrumb handle");
    assert.match(result.imports.join("\n"), /handle as handle0/);
    assert.match(result.imports.join("\n"), /loader as loader0/);
  });
}
