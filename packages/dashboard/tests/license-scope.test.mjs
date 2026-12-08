import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { readExcludedHashes, SCAN_ALLOW, scanTree } from "../scripts/license-scope.mjs"
import { tmpDir, write } from "./helpers.mjs"

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

test("shipped scanner detects restricted paths but cannot classify neutrally renamed bytes", t => {
  const root = tmpDir(t)
  // Nonproprietary synthetic marker; no backend source or hash corpus is added.
  const content = "export const syntheticMarker = true\n"
  const restricted = "src/packages/modules/rbac/synthetic.ts"
  write(root, restricted, content)
  const options = { srcRoot: path.join(root, "src"), excludedHashes: readExcludedHashes(packageRoot), allow: SCAN_ALLOW }
  assert.deepEqual(options.excludedHashes, [])
  assert.ok(scanTree(root, options).some(f => f.kind === "enterprise-path"))
  fs.renameSync(path.join(root, restricted), path.join(root, "src/renamed.ts"))
  assert.deepEqual(scanTree(root, options), [])
})

test("scanner recognizes imports and retained provenance while allowlisted upstream content is skipped", t => {
  const root = tmpDir(t)
  write(root, "src/import.ts", 'export { default } from "@medusajs/rbac"\n')
  write(root, "dist/bundle.js", "// src/packages/modules/audit/synthetic.ts\nexport const marker = true\n")
  write(root, "dist/bundle.js.map", JSON.stringify({ sources: ["../src/packages/modules/providers/auth-oidc/synthetic.ts"] }))
  write(root, "upstream/not-inspected.js", 'import "@medusajs/audit"\n')
  const findings = scanTree(root, { srcRoot: path.join(root, "src"), allow: SCAN_ALLOW })
  assert.deepEqual(new Set(findings.map(f => f.kind)), new Set(["enterprise-import", "enterprise-bundled-module", "enterprise-source-map"]))
  assert.ok(findings.every(f => !f.file.startsWith("upstream/")))
})
