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
  const consumer = await mkdtemp(path.join(tmpdir(), "manta-approval-package-"));
  const root = path.resolve(__dirname, "..");
  try {
    await mkdir(path.join(consumer, "node_modules/@mantajs"), { recursive: true });
    await symlink(root, path.join(consumer, "node_modules/@mantajs/approvals"));
    const require = createRequire(path.join(consumer, "consumer.cjs"));
    const [plugin] = await getResolvedPlugins(consumer, {
      plugins: [{ resolve: "@mantajs/approvals", options: {} }],
    } as any);
    assert.equal(plugin.name, "@mantajs/approvals");
    assert.equal(plugin.modules?.length, 1);
    const declaration = plugin.modules![0];
    assert("resolve" in declaration && typeof declaration.resolve === "string");
    const discovered = require.resolve(declaration.resolve);
    assert.equal(discovered, require.resolve("@mantajs/approvals/modules/approval"));
    assert.equal(require(discovered).APPROVAL_MODULE, "approval");
    assert.equal(typeof require("@mantajs/approvals/extensions").nativeApprovalPlacementResolver, "function");
    await access(discovered.replace(/\.js$/, ".d.ts"));
    await access(require.resolve("@mantajs/approvals/extensions").replace(/\.js$/, ".d.ts"));
  } finally {
    await rm(consumer, { recursive: true, force: true });
  }
});
