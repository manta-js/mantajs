import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "esbuild";

test("the facade installs directly on Core without the legacy engine package", async () => {
  const manifest = JSON.parse(await readFile(resolve(__dirname, "../package.json"), "utf8"));
  assert.equal(manifest.name, "@mantajs/sales-proposals");
  const suite = JSON.parse(await readFile(resolve(__dirname, "../../../package.json"), "utf8"));
  assert.equal(manifest.version, suite.version);
  assert.equal(manifest.peerDependencies["@mantajs/core"], suite.version);
  assert.equal(manifest.dependencies?.["@b2b/proposition-management"], undefined);
});

test("the standalone Admin page bundles its own editor without a legacy engine import", async () => {
  const result = await build({
    entryPoints: [resolve(__dirname, "../src/admin/routes/b2b/sales-proposals/[negotiation_id]/page.tsx")],
    bundle: true,
    packages: "external",
    format: "esm",
    platform: "browser",
    jsx: "automatic",
    write: false,
    metafile: true,
  });
  const dependencies = Object.values(result.metafile!.outputs).flatMap((output) => output.imports.map((entry) => entry.path));
  assert.equal(dependencies.some((entry) => entry.includes("@b2b/proposition-management")), false);
  assert.ok(result.outputFiles[0].text.includes("Publish"));
  assert.equal(result.outputFiles[0].text.includes("useExtension must be used within a ExtensionProvider"), false);
});
