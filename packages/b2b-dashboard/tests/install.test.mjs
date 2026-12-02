import assert from "node:assert/strict"
import fs from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { test } from "node:test"

import { BACKUP_SUFFIX, PACKAGE_ROOT, applyEdits, install, planConfigEdit } from "../scripts/install.mjs"
import { dashboardPackage, project, read } from "./helpers.mjs"

const ts = createRequire(path.join(PACKAGE_ROOT, "package.json"))("typescript")

const TS_CONFIG = `import { loadEnv, defineConfig } from "@medusajs/framework/utils"

loadEnv(process.env.NODE_ENV || "development", process.cwd())

module.exports = defineConfig({
  projectConfig: {
    databaseUrl: process.env.DATABASE_URL,
  },
  admin: {
    backendUrl: process.env.MEDUSA_BACKEND_URL,
    vite: () => ({ server: { allowedHosts: [".example.com"] } }),
  },
  plugins: [{ resolve: "@mantajs/core", options: {} }],
})
`

const plan = (text, opts = {}) => {
  const fileName = opts.fileName ?? "medusa-config.ts"
  const result = planConfigEdit(text, { fileName, ts, ...opts })
  return { ...result, after: applyEdits(text, result.edits) }
}

test("the admin option is wrapped and the rest of the file is kept", () => {
  const { status, after } = plan(TS_CONFIG)
  assert.equal(status, "planned")
  assert.ok(after.startsWith('import { withB2BDashboard } from "@mantajs/dashboard/config"\nimport { loadEnv'))
  assert.match(after, /admin: withB2BDashboard\(\{\n    backendUrl: process\.env\.MEDUSA_BACKEND_URL,\n    vite: \(\) => \(\{ server: \{ allowedHosts: \["\.example\.com"\] \} \}\),\n  \}\),/)
  // Everything but the two insertions is unchanged.
  const stripped = after
    .replace('import { withB2BDashboard } from "@mantajs/dashboard/config"\n', "")
    .replace("withB2BDashboard(", "")
    .replace("}),\n  plugins", "},\n  plugins")
  assert.equal(stripped, TS_CONFIG)
})

test("an ejected copy is passed to the helper", () => {
  const { after } = plan(TS_CONFIG, { ejected: "./b2b-dashboard" })
  assert.match(after, /\n  \}, \{ ejected: "\.\/b2b-dashboard" \}\),\n  plugins/)
})

test("a config without admin gets one", () => {
  const { status, after } = plan(`const { defineConfig } = require("@medusajs/framework/utils")
module.exports = defineConfig({ projectConfig: {} })
`, { fileName: "medusa-config.js" })
  assert.equal(status, "planned")
  assert.ok(after.startsWith('const { withB2BDashboard } = require("@mantajs/dashboard/config")\n'))
  assert.match(after, /defineConfig\(\{\n  admin: withB2BDashboard\(\{\}\), projectConfig/)
})

test("a shorthand admin property is wrapped", () => {
  const { after } = plan(`import { defineConfig } from "@medusajs/framework/utils"
const admin = { path: "/app" }
export default defineConfig({ admin })
`)
  assert.match(after, /defineConfig\(\{ admin: withB2BDashboard\(admin\) \}\)/)
})

test("quoted and static computed admin properties select the dashboard without losing host options", () => {
  for (const property of ['"admin"', "'admin'", '["admin"]']) {
    const text = `const { defineConfig } = require("@medusajs/framework/utils")
module.exports = defineConfig({ projectConfig: { databaseUrl: "synthetic" }, ${property}: { path: "/control", disable: false } })`
    const { status, after } = plan(text, { fileName: "medusa-config.js" })
    assert.equal(status, "planned")
    const result = { exports: {} }
    const requireFixture = (name) => name === "@mantajs/dashboard/config"
      ? { withB2BDashboard: (admin) => ({ ...admin, selectedDashboard: "b2b" }) }
      : { defineConfig: (config) => config }
    new Function("require", "module", after)(requireFixture, result)
    assert.deepEqual(result.exports.admin, { path: "/control", disable: false, selectedDashboard: "b2b" }, property)
    assert.deepEqual(result.exports.projectConfig, { databaseUrl: "synthetic" })
  }
})

test("ambiguous admin overrides are refused without editing the config", () => {
  for (const properties of [
    'admin: {}, "admin": { path: "/control" }',
    'admin: {}, ...extra',
    '...extra, admin: {}',
    '[optionName]: {}, admin: {}',
  ]) {
    const text = `module.exports = defineConfig({ ${properties} })`
    const { status, after, edits } = plan(text, { fileName: "medusa-config.js" })
    assert.equal(status, "refused", properties)
    assert.deepEqual(edits, [])
    assert.equal(after, text)
  }
})

test("a configured file is reported as already configured", () => {
  const { after } = plan(TS_CONFIG)
  assert.equal(plan(after).status, "already-configured")
})

test("a comment or string naming the helper does not count as configured", () => {
  const text = `// Run b2b-dashboard install to wrap admin with withB2BDashboard.\n${TS_CONFIG}`.replace(
    "backendUrl:",
    'title: "withB2BDashboard",\n    backendUrl:'
  )
  const { status, after } = plan(text)
  assert.equal(status, "planned")
  assert.match(after, /admin: withB2BDashboard\(\{\n    title:/)
})

test("Enterprise access control and dashboard overrides are refused", () => {
  const rbac = plan(TS_CONFIG.replace("plugins:", 'modules: [{ resolve: "@medusajs/medusa/rbac" }],\n  plugins:'))
  assert.equal(rbac.status, "refused")
  assert.match(rbac.refusals.join("\n"), /does not support Medusa Enterprise access control/)
  assert.equal(rbac.edits.length, 0)

  const modules = plan(TS_CONFIG.replace("plugins:", "modules: { [Modules.RBAC]: true },\n  plugins:"))
  assert.equal(modules.status, "refused")

  const alias = plan(TS_CONFIG.replace("server:", 'resolve: { alias: { "@medusajs/dashboard": "./x" } }, server:'))
  assert.equal(alias.status, "refused")
  assert.match(alias.refusals.join("\n"), /already references @medusajs\/dashboard/)
})

test("ambiguous configs are refused", () => {
  assert.equal(plan("export default {}\n").status, "refused")
  assert.equal(plan("defineConfig(a)\ndefineConfig({})\n").status, "refused")
  assert.equal(plan("export default defineConfig(base)\n").status, "refused")
})

test("OAuth providers produce a note on the community login", () => {
  const { notes } = plan(TS_CONFIG.replace("projectConfig: {", 'projectConfig: {\n    http: { authMethodsPerActor: { user: ["emailpass", "google"] } },'))
  assert.match(notes.join("\n"), /email and password only/)
})

test("a dry run writes nothing", (t) => {
  const projectDir = project(t, { config: { name: "medusa-config.ts", text: TS_CONFIG } })
  const report = install({ projectDir, packageRoot: dashboardPackage(t) })
  assert.equal(report.status, "planned")
  assert.ok(report.diff.after.includes("withB2BDashboard("))
  assert.equal(read(projectDir, "medusa-config.ts"), TS_CONFIG)
  assert.ok(!fs.existsSync(path.join(projectDir, "medusa-config.ts" + BACKUP_SUFFIX)))
})

test("writing keeps a backup and refuses to run over it", (t) => {
  const projectDir = project(t, { config: { name: "medusa-config.ts", text: TS_CONFIG } })
  const packageRoot = dashboardPackage(t)
  const report = install({ projectDir, packageRoot, write: true })
  assert.equal(report.status, "written")
  assert.equal(read(projectDir, "medusa-config.ts" + BACKUP_SUFFIX), TS_CONFIG)
  assert.equal(read(projectDir, "medusa-config.ts"), report.diff.after)

  assert.equal(install({ projectDir, packageRoot, write: true }).status, "already-configured")

  fs.writeFileSync(path.join(projectDir, "medusa-config.ts"), TS_CONFIG)
  const again = install({ projectDir, packageRoot, write: true })
  assert.equal(again.status, "refused")
  assert.match(again.refusals.join("\n"), /already exists/)
  assert.equal(read(projectDir, "medusa-config.ts"), TS_CONFIG)
})

test("a Medusa version other than the qualified 2.23.1 blocks the installation", (t) => {
  const projectDir = project(t, {
    config: { name: "medusa-config.ts", text: TS_CONFIG },
    versions: { "@medusajs/medusa": "2.22.2" },
  })
  const report = install({ projectDir, packageRoot: dashboardPackage(t), write: true })
  assert.equal(report.status, "refused")
  assert.match(report.refusals.join("\n"), /@medusajs\/medusa: version-mismatch \(expected 2\.23\.1, installed 2\.22\.2\)/)
  assert.equal(read(projectDir, "medusa-config.ts"), TS_CONFIG)
})

test("a missing config or several configs are refused", (t) => {
  const packageRoot = dashboardPackage(t)
  assert.equal(install({ projectDir: project(t), packageRoot }).status, "refused")
  const projectDir = project(t, { config: { name: "medusa-config.ts", text: TS_CONFIG } })
  fs.writeFileSync(path.join(projectDir, "medusa-config.js"), TS_CONFIG)
  assert.throws(() => install({ projectDir, packageRoot }), /several medusa-config files/)
})
