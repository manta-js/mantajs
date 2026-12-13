import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, symlink, access } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { getResolvedPlugins } from "@medusajs/framework/utils";

/** Run against a built package: native Medusa discovery must resolve its own
 * generated specifier, not just the explicitly documented module alias. */
test("built package supports native plugin discovery and public typed entry points", async () => {
  const consumer = await mkdtemp(path.join(tmpdir(), "manta-sales-package-"));
  const root = path.resolve(__dirname, "..");
  try {
    await mkdir(path.join(consumer, "node_modules/@mantajs"), { recursive: true });
    await symlink(root, path.join(consumer, "node_modules/@mantajs/sales-representative"));
    const require = createRequire(path.join(consumer, "consumer.cjs"));
    const [plugin] = await getResolvedPlugins(consumer, {
      plugins: [{ resolve: "@mantajs/sales-representative", options: {} }],
    } as any);
    assert.equal(plugin.name, "@mantajs/sales-representative");
    assert.equal(plugin.modules?.length, 1);
    const discovered = require.resolve(plugin.modules![0].resolve);
    assert.equal(discovered, require.resolve("@mantajs/sales-representative/modules/sales-representative"));
    assert.equal(require(discovered).SALES_REPRESENTATIVE_MODULE, "sales_representative");
    assert.equal(typeof require("@mantajs/sales-representative/portfolio").orderPredicate, "function");
    await access(discovered.replace(/\.js$/, ".d.ts"));
    await access(require.resolve("@mantajs/sales-representative/portfolio").replace(/\.js$/, ".d.ts"));
  } finally {
    await rm(consumer, { recursive: true, force: true });
  }
});
