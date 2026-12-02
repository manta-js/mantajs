// Plans, and with `write: true` applies, the medusa-config change that selects
// the B2B dashboard. The plan is computed on the TypeScript syntax tree and
// only wraps the `admin` option; the rest of the file is kept byte for byte.
// A backup is written first and the command refuses to run twice over it.

import fs from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath } from "node:url"

import { buildInventory } from "./inventory.mjs"

export const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
export const CONFIG_FILES = ["medusa-config.ts", "medusa-config.js", "medusa-config.mjs", "medusa-config.cjs"]
export const BACKUP_SUFFIX = ".b2b-dashboard.bak"
export const HELPER = "withB2BDashboard"
export const HELPER_SOURCE = "@mantajs/dashboard/config"

// Enterprise access control is not supported by this community fork.
const ENTERPRISE_PATTERNS = [
  { re: /["']@medusajs\/(medusa\/)?rbac["']/, reason: "the RBAC module is configured" },
  { re: /\bModules\.RBAC\b/, reason: "the RBAC module is configured" },
]

function loadTypeScript(projectDir) {
  for (const from of [path.join(projectDir, "package.json"), path.join(PACKAGE_ROOT, "package.json")]) {
    try {
      return createRequire(from)("typescript")
    } catch {}
  }
  return null
}

export function findConfig(projectDir) {
  const found = CONFIG_FILES.map((name) => path.join(projectDir, name)).filter((file) => fs.existsSync(file))
  if (found.length > 1) throw new Error(`several medusa-config files: ${found.map((f) => path.basename(f)).join(", ")}`)
  return found[0] ?? null
}

function optionsLiteral(ejected) {
  return ejected ? `, { ejected: ${JSON.stringify(ejected)} }` : ""
}

/**
 * Computes the edits for `text`. Returns { status, edits, refusals, notes }.
 * status: "planned" | "already-configured" | "refused".
 */
export function planConfigEdit(text, { fileName, ts, ejected }) {
  const refusals = []
  const notes = []
  for (const { re, reason } of ENTERPRISE_PATTERNS) {
    if (re.test(text)) refusals.push(`${reason}; @mantajs/dashboard does not support Medusa Enterprise access control`)
  }
  if (/["']@medusajs\/dashboard(\/[a-z]+)?["']/.test(text)) {
    refusals.push("medusa-config already references @medusajs/dashboard (alias or override); remove it first")
  }
  const kind = fileName.endsWith(".ts") ? ts.ScriptKind.TS : ts.ScriptKind.JS
  const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, kind)

  // Calls only: comments and strings that name the helper do not count.
  const calls = []
  let helperCalled = false
  const visit = (node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      if (node.expression.text === "defineConfig") calls.push(node)
      if (node.expression.text === HELPER) helperCalled = true
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  if (refusals.length) return { status: "refused", edits: [], refusals, notes }
  if (calls.length !== 1) {
    refusals.push(`expected one defineConfig(...) call, found ${calls.length}`)
    return { status: "refused", edits: [], refusals, notes }
  }
  const arg = calls[0].arguments[0]
  if (!arg || !ts.isObjectLiteralExpression(arg)) {
    refusals.push("defineConfig is not called with an object literal")
    return { status: "refused", edits: [], refusals, notes }
  }

  // Only statically named options can be edited without an unknown property
  // overriding the selected dashboard when the object is evaluated.
  const propertyName = (node) => {
    if (!node.name) return null
    const name = ts.isComputedPropertyName(node.name) ? node.name.expression : node.name
    if (ts.isIdentifier(name) && !ts.isComputedPropertyName(node.name)) return name.text
    if (ts.isStringLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name)) return name.text
    return null
  }
  if (arg.properties.some((node) => ts.isSpreadAssignment(node)
    || node.name && ts.isComputedPropertyName(node.name) && propertyName(node) === null)) {
    refusals.push("top-level spreads and dynamic option names are ambiguous; use explicit options before installing")
    return { status: "refused", edits: [], refusals, notes }
  }
  const admins = arg.properties.filter((node) => propertyName(node) === "admin")
  if (admins.length > 1) {
    refusals.push("several admin options can override the dashboard selection")
    return { status: "refused", edits: [], refusals, notes }
  }
  if (helperCalled) {
    return { status: "already-configured", edits: [], refusals, notes }
  }

  const edits = []
  const options = optionsLiteral(ejected)
  const [admin] = admins
  if (admin) {
    if (ts.isShorthandPropertyAssignment(admin)) {
      edits.push({ start: admin.getStart(source), end: admin.getEnd(), text: `admin: ${HELPER}(admin${options})` })
    } else if (ts.isPropertyAssignment(admin)) {
      const init = admin.initializer
      edits.push({ start: init.getStart(source), end: init.getStart(source), text: `${HELPER}(` })
      edits.push({ start: init.getEnd(), end: init.getEnd(), text: `${options})` })
    } else {
      refusals.push("the admin option is not a plain property")
      return { status: "refused", edits: [], refusals, notes }
    }
  } else {
    const at = arg.getStart(source) + 1
    edits.push({ start: at, end: at, text: `\n  admin: ${HELPER}({}${options}),` })
  }

  const hasImports = source.statements.some((s) => ts.isImportDeclaration(s))
  const line = hasImports
    ? `import { ${HELPER} } from "${HELPER_SOURCE}"\n`
    : `const { ${HELPER} } = require("${HELPER_SOURCE}")\n`
  edits.push({ start: 0, end: 0, text: line })

  if (/auth-(google|github)|authMethodsPerActor/.test(text)) {
    notes.push(
      "OAuth providers are configured. The community login offers email and password only; " +
        "single sign-on for admin users is a Medusa Enterprise feature and is not provided."
    )
  }
  return { status: "planned", edits, refusals, notes }
}

export function applyEdits(text, edits) {
  return [...edits]
    .sort((a, b) => b.start - a.start || b.end - a.end)
    .reduce((out, e) => out.slice(0, e.start) + e.text + out.slice(e.end), text)
}

/**
 * Plans the installation in `projectDir`. Writes only when `write` is true and
 * every check passed.
 */
export function install({ projectDir, write = false, ejected, packageRoot = PACKAGE_ROOT }) {
  const report = { projectDir, write, config: null, status: null, refusals: [], notes: [], inventory: null }
  if (!fs.existsSync(path.join(projectDir, "package.json"))) {
    throw new Error(`${projectDir} has no package.json`)
  }
  const packageJson = JSON.parse(fs.readFileSync(path.join(packageRoot, "package.json"), "utf8"))
  const srcDir = ejected ? path.resolve(projectDir, ejected, "src") : path.join(packageRoot, "src")
  report.inventory = buildInventory({ projectDir, packageJson, srcDir })
  for (const row of report.inventory.blocking) {
    report.refusals.push(`${row.name}: ${row.status} (expected ${row.expected ?? "any"}, installed ${row.installed ?? "none"})`)
  }
  if (fs.existsSync(path.join(projectDir, "node_modules/@medusajs/rbac/package.json"))) {
    report.notes.push(
      "@medusajs/rbac is installed. If the RBAC module is enabled on the server, the community dashboard refuses to run."
    )
  }

  const file = findConfig(projectDir)
  if (!file) {
    report.refusals.push("no medusa-config file found")
    report.status = "refused"
    return report
  }
  report.config = file
  const ts = loadTypeScript(projectDir)
  if (!ts) {
    report.refusals.push("typescript is required to edit medusa-config safely")
    report.status = "refused"
    return report
  }
  const text = fs.readFileSync(file, "utf8")
  const plan = planConfigEdit(text, { fileName: file, ts, ejected })
  report.refusals.push(...plan.refusals)
  report.notes.push(...plan.notes)
  report.status = report.refusals.length ? "refused" : plan.status
  if (report.status !== "planned") return report

  const next = applyEdits(text, plan.edits)
  report.diff = { before: text, after: next }
  if (!write) return report

  const backup = file + BACKUP_SUFFIX
  if (fs.existsSync(backup)) {
    report.refusals.push(`${path.basename(backup)} already exists; restore or remove it first`)
    report.status = "refused"
    return report
  }
  fs.copyFileSync(file, backup, fs.constants.COPYFILE_EXCL)
  fs.writeFileSync(file, next)
  report.backup = backup
  report.status = "written"
  return report
}
