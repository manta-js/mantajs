import assert from "node:assert/strict"
import fs from "node:fs"
import ts from "typescript"
import config from "../config/index.mts"
import { record, evaluatedConfig, defined } from "./helpers.mts"
import { createRequire } from "node:module"
import path from "node:path"
import { test } from "node:test"

import { BACKUP_SUFFIX, PACKAGE_ROOT, applyEdits, install, planConfigEdit } from "../scripts/install.mts"
import { dashboardPackage, project, read, write } from "./helpers.mts"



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

const plan = (text: string, opts: { fileName?: string; ejected?: string } = {}) => {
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
    const result: { exports: unknown } = { exports: {} }
    const requireFixture = (name: string) => name === "@mantajs/dashboard/config"
      ? { withB2BDashboard: (admin: Record<string, unknown>) => ({ ...admin, selectedDashboard: "b2b" }) }
      : { defineConfig: (config: unknown) => config }
    new Function("require", "module", after)(requireFixture, result)
    assert.deepEqual(evaluatedConfig(result.exports).admin, { path: "/control", disable: false, selectedDashboard: "b2b" }, property)
    assert.deepEqual(evaluatedConfig(result.exports).projectConfig, { databaseUrl: "synthetic" })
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

test("native Enterprise integration config is preserved while dashboard overrides are refused", () => {
  const rbac = plan(TS_CONFIG.replace("plugins:", 'modules: [{ resolve: "@medusajs/medusa/rbac" }],\n  plugins:'))
  assert.equal(rbac.status, "planned")
  assert.ok(rbac.edits.length > 0)

  const modules = plan(TS_CONFIG.replace("plugins:", "modules: { [Modules.RBAC]: true },\n  plugins:"))
  assert.equal(modules.status, "planned")

  const alias = plan(TS_CONFIG.replace("server:", 'resolve: { alias: { "@medusajs/dashboard": "./x" } }, server:'))
  assert.equal(alias.status, "refused")
  assert.match(alias.refusals.join("\n"), /already references @medusajs\/dashboard/)
})

test("ambiguous configs are refused", () => {
  assert.equal(plan("export default {}\n").status, "refused")
  assert.equal(plan("defineConfig(a)\ndefineConfig({})\n").status, "refused")
  assert.equal(plan("export default defineConfig(base)\n").status, "refused")
})

test("OAuth providers retain the native SSO gates and document backend licensing", () => {
  const { notes } = plan(TS_CONFIG.replace("projectConfig: {", 'projectConfig: {\n    http: { authMethodsPerActor: { user: ["emailpass", "google"] } },'))
  assert.match(notes.join("\n"), /Native SSO integration and feature gates are retained/)
})

test("a dry run writes nothing", (t) => {
  const projectDir = project(t, { config: { name: "medusa-config.ts", text: TS_CONFIG } })
  const report = install({ projectDir, packageRoot: dashboardPackage(t) })
  assert.equal(report.status, "planned")
  assert.ok(defined(report.diff).after.includes("withB2BDashboard("))
  assert.equal(read(projectDir, "medusa-config.ts"), TS_CONFIG)
  assert.ok(!fs.existsSync(path.join(projectDir, "medusa-config.ts" + BACKUP_SUFFIX)))
})

test("writing keeps a backup and refuses to run over it", (t) => {
  const projectDir = project(t, { config: { name: "medusa-config.ts", text: TS_CONFIG } })
  const packageRoot = dashboardPackage(t)
  const report = install({ projectDir, packageRoot, write: true })
  assert.equal(report.status, "written")
  assert.equal(read(projectDir, "medusa-config.ts" + BACKUP_SUFFIX), TS_CONFIG)
  assert.equal(read(projectDir, "medusa-config.ts"), defined(report.diff).after)

  assert.equal(install({ projectDir, packageRoot, write: true }).status, "already-configured")

  fs.writeFileSync(path.join(projectDir, "medusa-config.ts"), TS_CONFIG)
  const again = install({ projectDir, packageRoot, write: true })
  assert.equal(again.status, "refused")
  assert.match(again.refusals.join("\n"), /already exists/)
  assert.equal(read(projectDir, "medusa-config.ts"), TS_CONFIG)
})

test("project TypeScript without isSatisfiesExpression still plans and writes a common config safely", (t) => {
  const projectDir = project(t, { config: { name: "medusa-config.ts", text: TS_CONFIG } })
  const packageRoot = dashboardPackage(t)
  const nativeTypeScript = createRequire(path.join(PACKAGE_ROOT, "package.json")).resolve("typescript")
  // Model only the absent pre-4.9 API. This does not claim that every older
  // TypeScript parser or syntax version is supported.
  write(projectDir, "node_modules/typescript/package.json", JSON.stringify({ name: "typescript", main: "index.cjs" }))
  write(projectDir, "node_modules/typescript/index.cjs", `const parser = { ...require(${JSON.stringify(nativeTypeScript)}) }; delete parser.isSatisfiesExpression; module.exports = parser;`)
  assert.equal(record(createRequire(path.join(projectDir, "package.json"))("typescript") as unknown).isSatisfiesExpression, undefined)
  const untouched = path.join(projectDir, "merchant-config-must-not-run")
  const text = `require("node:fs").writeFileSync(${JSON.stringify(untouched)}, "unexpected execution")\n` + TS_CONFIG
  write(projectDir, "medusa-config.ts", text)
  const preview = install({ projectDir, packageRoot })
  assert.equal(preview.status, "planned")
  assert.match(defined(preview.diff).after, /withB2BDashboard\(/)
  assert.equal(read(projectDir, "medusa-config.ts"), text)
  assert.equal(fs.existsSync(path.join(projectDir, "medusa-config.ts" + BACKUP_SUFFIX)), false)
  assert.equal(fs.existsSync(untouched), false)

  const written = install({ projectDir, packageRoot, write: true })
  assert.equal(written.status, "written")
  assert.equal(read(projectDir, "medusa-config.ts"), defined(preview.diff).after)
  assert.equal(read(projectDir, "medusa-config.ts" + BACKUP_SUFFIX), text)
  assert.equal(fs.existsSync(untouched), false)
  assert.equal(install({ projectDir, packageRoot, write: true }).status, "already-configured")
  write(projectDir, "medusa-config.ts", text)
  const refused = install({ projectDir, packageRoot, write: true })
  assert.equal(refused.status, "refused")
  assert.match(refused.refusals.join("\n"), /already exists/)
  assert.equal(read(projectDir, "medusa-config.ts"), text)
  assert.equal(read(projectDir, "medusa-config.ts" + BACKUP_SUFFIX), text)
  assert.equal(fs.existsSync(untouched), false)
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

const helperSource = '"@mantajs/dashboard/config"'
const bindings = [
  ['medusa-config.cjs', `const { withB2BDashboard } = require(${helperSource})`, 'withB2BDashboard'],
  ['medusa-config.cjs', `const { withB2BDashboard: select } = require(${helperSource})`, 'select'],
  ['medusa-config.mjs', `import { withB2BDashboard } from ${helperSource}`, 'withB2BDashboard'],
  ['medusa-config.ts', `import { withB2BDashboard as select } from ${helperSource}`, 'select'],
  ['medusa-config.ts', `import * as dashboard from ${helperSource}`, 'dashboard.withB2BDashboard'],
  ['medusa-config.cjs', `const dashboard = require(${helperSource})`, 'dashboard.withB2BDashboard'],
  ['medusa-config.cjs', `const select = require(${helperSource}).withB2BDashboard`, 'select'],
  ['medusa-config.ts', `import dashboard = require(${helperSource})`, 'dashboard.withB2BDashboard'],
]
for (const [fileName, binding, helper] of bindings) {
  test(`DASH-001 reuses ${binding}`, () => {
    const input = `${binding}\n${fileName.endsWith('.cjs') ? 'module.exports =' : 'export default'} defineConfig({ admin: { path: '/app' } })`
    const result = plan(input, { fileName })
    assert.equal(result.status, 'planned')
    assert.equal(result.after.split('@mantajs/dashboard/config').length, 2)
    assert.ok(result.after.includes(`admin: ${helper}({ path: '/app' })`))
    const js = ts.transpileModule(result.after, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
    const output: { exports: unknown } = { exports: {} }
    new Function('require', 'module', 'exports', 'defineConfig', js)(
      () => ({ withB2BDashboard: (admin: Record<string, unknown>) => ({ ...admin, selected: true }) }), output, output.exports, (config: unknown) => config)
    assert.deepEqual(evaluatedConfig(output.exports).admin, { path: '/app', selected: true })
    assert.equal(plan(result.after, { fileName }).status, 'already-configured')
  })
}

test('DASH-001 refuses conflicting, type-only and shadowed helper bindings without edits', () => {
  for (const binding of [
    'const withB2BDashboard = unrelated',
    `import type { withB2BDashboard } from ${helperSource}`,
    `import { type withB2BDashboard } from ${helperSource}`,
    `import { withB2BDashboard } from "other"`,
    `import { withB2BDashboard } from ${helperSource}\nconst withB2BDashboard = unrelated`,
  ]) {
    const input = `${binding}\nexport default defineConfig({ admin: {} })`
    const result = plan(input)
    assert.equal(result.status, 'refused', binding)
    assert.equal(result.after, input)
  }
})

test('DASH-002 helper calls outside the effective admin do not count as installed', () => {
  for (const unused of ['function unused() { return withB2BDashboard({}) }', 'const unused = withB2BDashboard({})']) {
    const input = `import { withB2BDashboard } from ${helperSource}\n${unused}\nexport default defineConfig({ admin: {} })`
    const result = plan(input)
    assert.equal(result.status, 'planned')
    assert.match(result.after, /defineConfig\(\{ admin: withB2BDashboard\(\{\}\) \}\)/)
  }
})

test('DASH-002 updates direct ejection options and keeps matching selections unchanged', () => {
  for (const options of ['', ', { ejected: "./old", other: true }']) {
    const input = `import { withB2BDashboard } from ${helperSource}\nexport default defineConfig({ admin: withB2BDashboard({ path: '/app' }${options}) })`
    const result = plan(input, { ejected: './custom-admin' })
    assert.equal(result.status, 'planned')
    assert.match(result.after, /ejected: "\.\/custom-admin"/)
    if (options) assert.match(result.after, /other: true/)
    const js = ts.transpileModule(result.after, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
    const output: { exports: unknown } = { exports: {} }
    new Function('require', 'module', 'exports', 'defineConfig', js)(
      () => ({ withB2BDashboard: (admin: Record<string, unknown>, selected: Record<string, unknown>) => ({ ...admin, ...selected }) }), output, output.exports, (config: unknown) => config)
    assert.equal(evaluatedConfig(output.exports).admin.path, '/app')
    assert.equal(evaluatedConfig(output.exports).admin.ejected, './custom-admin')
    if (options) assert.equal(evaluatedConfig(output.exports).admin.other, true)
    assert.equal(plan(result.after, { ejected: './custom-admin' }).status, 'already-configured')
    assert.equal(plan(result.after).status, 'already-configured')
  }
})

test('DASH-002 recognizes const admin bindings and refuses unsafe ejection edits', () => {
  const prefix = `import { withB2BDashboard } from ${helperSource}\n`
  const input = `${prefix}const admin = withB2BDashboard({})\nexport default defineConfig({ admin })`
  assert.equal(plan(input).status, 'already-configured')
  for (const text of [input, `${prefix}export default defineConfig({ admin: withB2BDashboard({}, options) })`]) {
    const result = plan(text, { ejected: './custom-admin' })
    assert.equal(result.status, 'refused')
    assert.equal(result.after, text)
  }
})

test('DASH-001 invalid configuration is refused before backup or write', (t) => {
  for (const text of ['module.exports = defineConfig({ admin: { )', 'const duplicate = 1; const duplicate = 2; module.exports = defineConfig({})']) {
    const projectDir = project(t, { config: { name: 'medusa-config.js', text } })
    const result = install({ projectDir, packageRoot: dashboardPackage(t), write: true })
    assert.equal(result.status, 'refused')
    assert.equal(read(projectDir, 'medusa-config.js'), text)
    assert.equal(fs.existsSync(path.join(projectDir, 'medusa-config.js' + BACKUP_SUFFIX)), false)
  }
})

test('installer reuses a helper import when writing and backs up the valid original', (t) => {
  const text = `import { withB2BDashboard as select } from ${helperSource}\nconst admin: { path: string } = { path: '/app' }\nexport default defineConfig({ admin })`
  const projectDir = project(t, { config: { name: 'medusa-config.ts', text } })
  const report = install({ projectDir, packageRoot: dashboardPackage(t), write: true })
  assert.equal(report.status, 'written')
  assert.equal(read(projectDir, 'medusa-config.ts' + BACKUP_SUFFIX), text)
  const after = read(projectDir, 'medusa-config.ts')
  assert.equal(after.split('@mantajs/dashboard/config').length, 2)
  assert.match(after, /admin: select\(admin\)/)
  assert.equal(plan(after).status, 'already-configured')
})

test('unsupported ejection changes leave configuration and backup untouched', (t) => {
  const text = `import { withB2BDashboard } from ${helperSource}\nexport default defineConfig({ admin: withB2BDashboard({}, options) })`
  const projectDir = project(t, { config: { name: 'medusa-config.ts', text } })
  fs.mkdirSync(path.join(projectDir, 'custom-admin/src'), { recursive: true })
  const report = install({ projectDir, packageRoot: dashboardPackage(t), write: true, ejected: './custom-admin' })
  assert.equal(report.status, 'refused')
  assert.equal(read(projectDir, 'medusa-config.ts'), text)
  assert.equal(fs.existsSync(path.join(projectDir, 'medusa-config.ts' + BACKUP_SUFFIX)), false)
})


test('helper shadowing at defineConfig is explicitly refused', () => {
  const text = `import { withB2BDashboard } from ${helperSource}
function config(withB2BDashboard) { return defineConfig({ admin: {} }) }
export default config(unrelated)`
  const result = plan(text)
  assert.equal(result.status, 'refused')
  assert.equal(result.after, text)
})

test('an ESM config without imports receives a runtime import', () => {
  const result = plan('export default defineConfig({ admin: {} })', { fileName: 'medusa-config.mjs' })
  assert.equal(result.status, 'planned')
  assert.ok(result.after.startsWith('import { withB2BDashboard }'))
})

for (const binding of [
  `const { withB2BDashboard } = require(${helperSource})`,
  `const { withB2BDashboard: select } = require(${helperSource})`,
  `const dashboard = require(${helperSource})`,
  `const select = require(${helperSource}).withB2BDashboard`,
  `import dashboard = require(${helperSource})`,
]) {
  test(`installer refuses a helper initialized after the selected config: ${binding}`, () => {
    const text = `module.exports = defineConfig({ admin: { path: '/app' } })\n${binding}`
    const fileName = binding.startsWith('import ') ? 'medusa-config.ts' : 'medusa-config.cjs'
    const execute = (source: string) => {
      const output: { exports: unknown } = { exports: {} }
      const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
      new Function('require', 'module', 'exports', 'defineConfig', js)(
        () => ({ withB2BDashboard: (admin: Record<string, unknown>) => ({ ...admin, selected: true }) }), output, output.exports, (config: unknown) => config)
      return evaluatedConfig(output.exports)
    }
    assert.equal(execute(text).admin.path, '/app', 'the original consumer config runs')
    const result = plan(text, { fileName })
    if (result.status === 'planned') assert.doesNotThrow(() => execute(result.after), 'a planned config must run without a temporal dead zone')
    assert.equal(result.status, 'refused')
    assert.equal(result.after, text)
  })
}

test('installer reuses a hoisted ESM import declared after defineConfig', async () => {
  const text = `const defineConfig = (config) => config\nexport default defineConfig({ admin: { path: '/app' } })\nimport { withB2BDashboard } from ${helperSource}`
  const result = plan(text, { fileName: 'medusa-config.mjs' })
  assert.equal(result.status, 'planned')
  const fixture = 'data:text/javascript,' + encodeURIComponent('export const withB2BDashboard = (admin) => ({ ...admin, selected: true })')
  const runnable = result.after.replace(helperSource, JSON.stringify(fixture))
  const evaluated: unknown = await import('data:text/javascript,' + encodeURIComponent(runnable))
  assert.deepEqual(evaluatedConfig(evaluated).admin, { path: '/app', selected: true })
})


test('a wrapper using a later CommonJS declaration is refused instead of already configured', () => {
  const text = `module.exports = defineConfig({ admin: withB2BDashboard({}) })
const { withB2BDashboard } = require(${helperSource})`
  const result = plan(text, { fileName: 'medusa-config.cjs' })
  assert.equal(result.status, 'refused')
  assert.equal(result.after, text)
})

test('installer refuses a factory called before its CommonJS helper initializes', () => {
  const text = `module.exports = makeConfig()\nconst { withB2BDashboard } = require(${helperSource})\nfunction makeConfig() { return defineConfig({ admin: { path: '/app' } }) }`
  const execute = (source: string) => {
    const output: { exports: unknown } = { exports: {} }
    new Function('require', 'module', 'defineConfig', source)(
      () => ({ withB2BDashboard: (admin: Record<string, unknown>) => ({ ...admin, selected: true }) }), output, (config: unknown) => config)
    return evaluatedConfig(output.exports)
  }
  assert.equal(execute(text).admin.path, '/app')
  const result = plan(text, { fileName: 'medusa-config.cjs' })
  if (result.status === 'planned') assert.doesNotThrow(() => execute(result.after), 'a factory must not introduce access before helper initialization')
  assert.equal(result.status, 'refused')
  assert.equal(result.after, text)
})

test('refusing a later CommonJS helper leaves config and backup untouched', (t) => {
  const text = `module.exports = defineConfig({ admin: {} })\nconst { withB2BDashboard } = require(${helperSource})`
  const projectDir = project(t, { config: { name: 'medusa-config.cjs', text } })
  const result = install({ projectDir, packageRoot: dashboardPackage(t), write: true })
  assert.equal(result.status, 'refused')
  assert.equal(read(projectDir, 'medusa-config.cjs'), text)
  assert.equal(fs.existsSync(path.join(projectDir, 'medusa-config.cjs' + BACKUP_SUFFIX)), false)
})

for (const [fileName, text] of [
  ['medusa-config.cjs', `import { withB2BDashboard } from ${helperSource}\nmodule.exports = defineConfig({ admin: {} })`],
  ['medusa-config.js', 'const admin: object = {}; module.exports = defineConfig({ admin })'],
]) {
  test(`invalid ${fileName} syntax is refused without config or backup writes`, (t) => {
    const projectDir = project(t, { config: { name: fileName, text } })
    const result = install({ projectDir, packageRoot: dashboardPackage(t), write: true })
    assert.equal(result.status, 'refused')
    assert.equal(read(projectDir, fileName), text)
    assert.equal(fs.existsSync(path.join(projectDir, fileName + BACKUP_SUFFIX)), false)
  })
}

for (const fileName of ['medusa-config.ts', 'medusa-config.js']) {
  for (const binding of [
    `import { withB2BDashboard } from ${helperSource}`,
    `import { withB2BDashboard as select } from ${helperSource}`,
    `import * as dashboard from ${helperSource}`,
  ]) {
    test(`OPUS F1 refuses a late ${fileName} import before CommonJS emit: ${binding}`, (t) => {
      const text = `const defineConfig = (config) => config\nexport default defineConfig({ admin: { path: '/app' } })\n${binding}`
      const execute = (source: string) => {
        const output: { exports: unknown } = { exports: {} }
        const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
        new Function('require', 'module', 'exports', js)(
          () => ({ withB2BDashboard: (admin: Record<string, unknown>) => ({ ...admin, selected: true }) }), output, output.exports)
        return evaluatedConfig(output.exports)
      }
      assert.equal(execute(text).admin.path, '/app', 'the original CommonJS-emitted config runs')
      const result = plan(text, { fileName })
      if (result.status === 'planned') assert.doesNotThrow(() => execute(result.after), 'CommonJS emit must not introduce access before import initialization')
      assert.equal(result.status, 'refused')
      assert.equal(result.after, text)
      const projectDir = project(t, { config: { name: fileName, text } })
      const report = install({ projectDir, packageRoot: dashboardPackage(t), write: true })
      assert.equal(report.status, 'refused')
      assert.equal(read(projectDir, fileName), text)
      assert.equal(fs.existsSync(path.join(projectDir, fileName + BACKUP_SUFFIX)), false)
    })
  }
}

test('OPUS F2 the real helper is not idempotent even when both selections are ejected', (t) => {
  const { withB2BDashboard } = config
  const packageRoot = dashboardPackage(t)
  fs.writeFileSync(path.join(packageRoot, 'EJECTED.json'), '{}')
  const once = withB2BDashboard({ path: '/app' }, { ejected: packageRoot })
  const vite = once.vite({})
  assert.ok(vite.resolve && Array.isArray(vite.resolve.alias))
  assert.equal(vite.resolve.alias[0].replacement, path.join(packageRoot, 'src/app.tsx'))
  const twice = withB2BDashboard(once, { ejected: packageRoot })
  assert.throws(() => twice.vite({}), /already aliases/)
})

for (const expression of ['buildAdmin()', 'useCustom ? buildAdmin() : {}', '{ ...buildAdmin() }']) {
  test(`OPUS F2 refuses an opaque existing ejected helper selection: ${expression}`, (t) => {
    const text = `import { withB2BDashboard } from ${helperSource}\nconst buildAdmin = () => withB2BDashboard({ path: '/app' }, { ejected: './mine' })\nexport default defineConfig({ admin: ${expression} })`
    for (const ejected of [undefined, './other']) {
      const result = plan(text, { ejected })
      assert.equal(result.status, 'refused')
      assert.equal(result.after, text)
      const projectDir = project(t, { config: { name: 'medusa-config.ts', text } })
      if (ejected) fs.mkdirSync(path.join(projectDir, ejected, 'src'), { recursive: true })
      const report = install({ projectDir, packageRoot: dashboardPackage(t), write: true, ejected })
      assert.equal(report.status, 'refused')
      assert.equal(read(projectDir, 'medusa-config.ts'), text)
      assert.equal(fs.existsSync(path.join(projectDir, 'medusa-config.ts' + BACKUP_SUFFIX)), false)
    }
  })
}
