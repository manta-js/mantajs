import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import type { TestContext } from "node:test"
import { test } from "node:test"
import { fileURLToPath } from "node:url"

import { PINNED_MEDUSA, buildInventory, importedPackages, packageName } from "../scripts/inventory.mts"
import { json, record, array, defined } from "./helpers.mts"
import { dashboardPackage, project, tmpDir, write } from "./helpers.mts"

const PACKAGE_JSON = { dependencies: { react: "^18.3.1", "date-fns": "^3.6.0" } }

function sources(t: TestContext) {
  const dir = tmpDir(t)
  write(dir, "a.tsx", 'import React from "react"\nimport { format } from "date-fns/format"\nimport "./local"\n')
  write(dir, "b.ts", 'import type { HttpTypes } from "@medusajs/types"\nconst x = await import("@medusajs/js-sdk")\nimport "virtual:medusa/forms"\n')
  write(dir, "__tests__/c.spec.tsx", 'import { render } from "@testing-library/react"\n')
  return dir
}

test("package names are read from bare specifiers", () => {
  assert.equal(packageName("@medusajs/ui/dist/x"), "@medusajs/ui")
  assert.equal(packageName("date-fns/format"), "date-fns")
  assert.equal(packageName("virtual:medusa/forms"), null)
  assert.equal(packageName("node:fs"), null)
})

test("runtime imports are listed, tests and relative imports are not", (t) => {
  assert.deepEqual(importedPackages(sources(t)), ["@medusajs/js-sdk", "@medusajs/types", "date-fns", "react"])
})

test("strings and JSX text that contain from or import are not imports", (t) => {
  const dir = tmpDir(t)
  write(
    dir,
    "d.tsx",
    [
      'import {',
      '  useSearchParams,',
      '} from "react-router-dom"',
      'export { Thing } from "@medusajs/ui"',
      'const a = <p className="x">Moved from "{source}" to {target}</p>',
      "const b = t('Imported from ', { a })",
      'const c = <Hint>Drag from "dropped onto a specific entry"</Hint>',
      'const d = `import "${name}"`',
      'export const Create = () => {',
      '  const id = params.get("id") // from "somewhere"',
      '}',
      'const e = import("lodash/debounce")',
      "",
    ].join("\n")
  )
  assert.deepEqual(importedPackages(dir), ["@medusajs/ui", "lodash", "react-router-dom"])
})

test("the pinned host packages must all be the qualified Medusa 2.23.1", (t) => {
  const projectDir = project(t, { extra: ["react", "date-fns"], versions: { "@medusajs/icons": "2.22.2", react: "18.3.1", "date-fns": "3.6.0" } })
  const { rows, blocking } = buildInventory({ projectDir, packageJson: PACKAGE_JSON, srcDir: sources(t) })
  for (const name of PINNED_MEDUSA) assert.ok(rows.some((row) => row.name === name), name)
  assert.deepEqual(
    blocking.map((row) => [row.name, row.status]),
    [["@medusajs/icons", "version-mismatch"]]
  )
  const react = rows.find((row) => row.name === "react")
  assert.deepEqual(react, { name: "react", expected: "^18.3.1", installed: "18.3.1", imported: true, status: "ok" })
})

test("a coherent 2.23.1 host is accepted independently of the vendored source version", (t) => {
  const projectDir = project(t, { extra: ["react", "date-fns"], versions: { react: "18.3.1", "date-fns": "3.6.0" } })
  const vendoredPackage = { ...PACKAGE_JSON, medusaDashboardFork: { upstreamVersion: "2.22.5" } }
  const { rows, blocking } = buildInventory({ projectDir, packageJson: vendoredPackage, srcDir: sources(t) })
  assert.deepEqual(blocking, [])
  for (const name of PINNED_MEDUSA) {
    assert.equal(defined(rows.find((row) => row.name === name)).expected, "2.23.1")
  }
})

test("every pinned host package refuses historical, future and prerelease mixtures", async (t) => {
  for (const name of PINNED_MEDUSA) {
    for (const version of ["2.22.5", "2.23.0", "2.23.2", "2.23.1-rc.1"]) {
      await t.test(`${name}@${version}`, (t) => {
        const projectDir = project(t, { extra: ["react", "date-fns"], versions: { [name]: version, react: "18.3.1", "date-fns": "3.6.0" } })
        const { blocking } = buildInventory({ projectDir, packageJson: PACKAGE_JSON, srcDir: sources(t) })
        assert.deepEqual(blocking.map((row) => [row.name, row.status]), [[name, "version-mismatch"]])
      })
    }
  }
})

test("missing runtime packages block, type-only packages do not", (t) => {
  const projectDir = project(t, { extra: ["react"], versions: { react: "18.3.1" } })
  const { rows, blocking } = buildInventory({ projectDir, packageJson: PACKAGE_JSON, srcDir: sources(t) })
  assert.equal(defined(rows.find((row) => row.name === "@medusajs/types")).status, "missing")
  assert.deepEqual(blocking.map((row) => row.name), ["date-fns"])
})

test("incompatible shared runtimes are refused even when the source does not import them directly", async (t) => {
  const constraints = { react: "^19.3.1", "react-dom": "^19.3.1", "react-router": "7.18.5", "react-router-dom": "7.18.5", "@medusajs/ui": "4.3.1", "@tanstack/react-query": "5.107.1", i18next: "27.1.1", "react-i18next": "18.0.1" }
  const valid = Object.fromEntries(Object.entries(constraints).map(([name, version]) => [name, version.replace(/^\^/, "")]))
  for (const name of Object.keys(constraints)) {
    await t.test(name, (t) => {
      const srcDir = tmpDir(t)
      write(srcDir, "app.ts", "export const app = true\n")
      const projectDir = project(t, { extra: Object.keys(constraints), versions: { ...valid, [name]: "1.0.0" } })
      const { blocking } = buildInventory({ projectDir, srcDir, packageJson: { dependencies: constraints } })
      assert.deepEqual(blocking.map(({ name, status }) => [name, status]), [[name, "version-mismatch"]])
    })
  }
})

test("shared runtime ranges accept compatible releases and refuse invalid or unqualified prereleases", (t) => {
  const srcDir = tmpDir(t)
  write(srcDir, "app.ts", 'import React from "react"\n')
  for (const [installed, accepted] of [["19.4.0", true], ["20.0.0", false], ["19.3.1-rc.1", false], ["not-a-version", false]] as const) {
    const projectDir = project(t, { versions: { react: installed } })
    const { blocking } = buildInventory({ projectDir, srcDir, packageJson: { dependencies: { react: "^19.3.1" } } })
    assert.equal(blocking.length === 0, accepted, installed)
  }
})

test("a missing shared runtime is refused even when it is only consumed through dependencies", (t) => {
  const srcDir = tmpDir(t)
  write(srcDir, "app.ts", "export const app = true\n")
  const projectDir = project(t)
  const { blocking } = buildInventory({ projectDir, srcDir, packageJson: { dependencies: { "react-router": "7.18.5" } } })
  assert.deepEqual(blocking.map(({ name, status }) => [name, status]), [["react-router", "missing"]])
})

test("the distributed inventory CLI loads using only its declared production validator", (t) => {
  const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
  const manifest = record(json(fs.readFileSync(path.join(packageRoot, "package.json"), "utf8")))
  assert.ok(record(manifest.dependencies).semver, "the CLI must declare its semver runtime dependency")
  const require = createRequire(path.join(packageRoot, "package.json"))
  const isolated = dashboardPackage(t)
  for (const dir of ["scripts", "config"]) {
    fs.cpSync(path.join(packageRoot, dir), path.join(isolated, dir), { recursive: true })
  }
  fs.cpSync(path.dirname(require.resolve("semver/package.json")), path.join(isolated, "node_modules/semver"), { recursive: true })
  const consumer = project(t, { versions: { react: "18.3.1" } })
  const output = execFileSync(process.execPath, [path.join(isolated, "scripts/cli.mjs"), "inventory"], { cwd: consumer, encoding: "utf8" })
  const report = record(json(output))
  assert.deepEqual(report.blocking, [])
  assert.equal(record(defined(array(report.rows).find(value => record(value).name === "react"))).status, "ok")
})
