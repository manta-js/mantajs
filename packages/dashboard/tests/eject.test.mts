import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"

import { PACKAGE_ROOT, eject, ejectedChanges } from "../scripts/eject.mts"
import { json, record, array, string } from "./helpers.mts"
import { dashboardPackage, project, read, tmpDir, write } from "./helpers.mts"

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex")

test("eject copies the sources, notices, preset and a manifest without tests", (t) => {
  const packageRoot = dashboardPackage(t)
  const projectDir = project(t)
  const result = eject({ projectDir, packageRoot })
  const out = path.join(projectDir, "b2b-dashboard")
  assert.equal(result.target, out)
  for (const rel of ["src/app.tsx", "src/index.css", "LICENSE", "NOTICE.md", "upstream/dashboard.json", "build/ui-preset.cjs", "EJECTED.json"]) {
    assert.ok(fs.existsSync(path.join(out, rel)), rel)
  }
  assert.ok(!fs.existsSync(path.join(out, "src/routes/home/__tests__")))
  assert.ok(!fs.existsSync(path.join(out, "src/lib/thing.test.ts")))
  const manifest = record(json(read(out, "EJECTED.json")))
  assert.equal(record(manifest.from).name, "@mantajs/dashboard")
  assert.equal(record(manifest.upstream).upstreamVersion, "2.23.1")
  assert.equal(record(manifest.license_scan).findings, 0)
  assert.ok(array(manifest.files).some((value) => { const f = record(value); return f.path === "src/app.tsx" && /^[0-9a-f]{64}$/.test(string(f.sha256)) }))
  assert.ok(array(manifest.dependencies).some((value) => { const row = record(value); return row.name === "react" && row.status === "ok" }))
  assert.deepEqual(ejectedChanges(out), [])
})

test("eject never overwrites an existing directory", (t) => {
  const packageRoot = dashboardPackage(t)
  const projectDir = project(t)
  write(projectDir, "b2b-dashboard/keep.txt", "merchant file")
  assert.throws(() => eject({ projectDir, packageRoot }), /already exists/)
  assert.equal(read(projectDir, "b2b-dashboard/keep.txt"), "merchant file")
})

test("eject refuses src/admin, paths outside the project and non-projects", (t) => {
  const packageRoot = dashboardPackage(t)
  const projectDir = project(t)
  assert.throws(() => eject({ projectDir, packageRoot, outDir: "src/admin/dashboard" }), /outside src\/admin/)
  assert.throws(() => eject({ projectDir, packageRoot, outDir: "../elsewhere" }), /outside the project/)
  assert.throws(() => eject({ projectDir: tmpDir(t), packageRoot }), /no package\.json/)
})

test("an Enterprise file in the sources aborts the ejection and leaves nothing behind", (t) => {
  const packageRoot = dashboardPackage(t, {
    files: { "src/lib/restricted.ts": 'export { default } from "@medusajs/rbac"\n' },
  })
  const projectDir = project(t)
  assert.throws(
    () => eject({ projectDir, packageRoot }),
    (error: unknown) => array(record(error).findings).some(f => record(f).kind === "enterprise-import")
  )
  assert.deepEqual(fs.readdirSync(projectDir).sort(), ["node_modules", "package.json"])
})

test("an explicitly supplied synthetic fingerprint catches an exact renamed copy (not a shipped corpus)", (t) => {
  const content = "export const renamed = true\n"
  const packageRoot = dashboardPackage(t, {
    files: {
      "src/lib/renamed.ts": content,
      "upstream/dashboard.json": JSON.stringify({ excluded: [{ path: "lib/original.ts", sha256: sha256(content) }] }),
    },
  })
  assert.throws(
    () => eject({ projectDir: project(t), packageRoot }),
    (error: unknown) => array(record(error).findings).some(f => record(f).kind === "enterprise-file-hash")
  )
})

test("ejectedChanges reports modified and deleted files", (t) => {
  const projectDir = project(t)
  const { target } = eject({ projectDir, packageRoot: dashboardPackage(t) })
  fs.appendFileSync(path.join(target, "src/app.tsx"), "// merchant change\n")
  fs.rmSync(path.join(target, "src/routes/home/home.tsx"))
  assert.deepEqual(
    ejectedChanges(target).sort((a, b) => a.path.localeCompare(b.path)),
    [
      { path: "src/app.tsx", status: "modified" },
      { path: "src/routes/home/home.tsx", status: "deleted" },
    ]
  )
})

test("the shipped sources eject with no license finding", (t) => {
  const projectDir = project(t, { extra: [] })
  const result = eject({ projectDir, packageRoot: PACKAGE_ROOT })
  assert.ok(result.files > 1000, `${result.files} files`)
  assert.ok(fs.existsSync(path.join(result.target, "src/app.tsx")))
})
