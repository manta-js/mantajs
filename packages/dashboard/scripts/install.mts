// Plans, and with `write: true` applies, the medusa-config change that selects
// the B2B dashboard. The plan is computed on the TypeScript syntax tree and
// only wraps the `admin` option; the rest of the file is kept byte for byte.
// A backup is written first and the command refuses to run twice over it.

import type TypeScript from "typescript"
import { dashboardPackage, readJson } from "./tool-data.mts"
import type { Inventory } from "./inventory.mts"

type TS = typeof TypeScript
export interface TextEdit { start: number; end: number; text: string }
export interface ConfigPlan { status: "planned" | "already-configured" | "refused"; edits: TextEdit[]; refusals: string[]; notes: string[] }
export interface ConfigEditOptions { fileName: string; ts: TS; ejected?: string }
interface HelperBinding { name: TypeScript.Identifier; symbol: TypeScript.Symbol | undefined; namespace: boolean; initializedAt: number }
export interface InstallOptions { projectDir: string; write?: boolean; ejected?: string; packageRoot?: string }
export interface InstallReport { projectDir: string; write: boolean; config: string | null; status: ConfigPlan["status"] | "written" | null; refusals: string[]; notes: string[]; inventory: Inventory | null; diff?: { before: string; after: string }; backup?: string }

import fs from "node:fs"
import Module, { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { Script } from "node:vm"

import { buildInventory } from "./inventory.mts"

export const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
export const CONFIG_FILES = ["medusa-config.ts", "medusa-config.js", "medusa-config.mjs", "medusa-config.cjs"]
export const BACKUP_SUFFIX = ".b2b-dashboard.bak"
export const HELPER = "withB2BDashboard"
export const HELPER_SOURCE = "@mantajs/dashboard/config"

function loadTypeScript(projectDir: string): TS | null {
  for (const from of [path.join(projectDir, "package.json"), path.join(PACKAGE_ROOT, "package.json")]) {
    try {
      // TypeScript is an executable compiler dependency, loaded from its public module API.
      return createRequire(from)("typescript") as TS
    } catch {}
  }
  return null
}

export function findConfig(projectDir: string): string | null {
  const found = CONFIG_FILES.map((name) => path.join(projectDir, name)).filter((file) => fs.existsSync(file))
  if (found.length > 1) throw new Error(`several medusa-config files: ${found.map((f) => path.basename(f)).join(", ")}`)
  return found[0] ?? null
}

function optionsLiteral(ejected: string | undefined): string {
  return ejected ? `, { ejected: ${JSON.stringify(ejected)} }` : ""
}

function configTree(text: string, { fileName, ts }: Pick<ConfigEditOptions, "fileName" | "ts">) {
  const kind = fileName.endsWith(".ts") ? ts.ScriptKind.TS : ts.ScriptKind.JS
  const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, kind)
  const host = ts.createCompilerHost({})
  host.getSourceFile = (name) => name === fileName ? source : undefined
  const program = ts.createProgram([fileName], { noLib: true, noResolve: true, allowJs: true, checkJs: true }, host)
  const checker = program.getTypeChecker()
  // Resolution/type errors in merchant dependencies are outside the edit, but
  // parser errors and colliding bindings must never be written to disk.
  const conflicts = new Set([2300, 2451, 2440, 2395, 2323, 2484, 2448, 2454])
  const diagnostics: Pick<TypeScript.Diagnostic, "messageText">[] = [...program.getSyntacticDiagnostics(source),
    ...program.getSemanticDiagnostics(source).filter((d) => conflicts.has(d.code))]
  if (fileName.endsWith(".cjs")) {
    try {
      // Compile Node's CommonJS wrapper without running merchant code. TypeScript
      // accepts module syntax in .cjs that the actual Node loader cannot parse.
      new Script(Module.wrap(text.replace(/^#![^\r\n]*/, "")), { filename: fileName })
    } catch {
      diagnostics.push({ messageText: "invalid CommonJS syntax" })
    }
  }
  return { source, checker, diagnostics }
}

/**
 * Computes the edits for `text`. Returns { status, edits, refusals, notes }.
 * status: "planned" | "already-configured" | "refused".
 */
export function planConfigEdit(text: string, { fileName, ts, ejected }: ConfigEditOptions): ConfigPlan {
  const refusals: string[] = []
  const notes: string[] = []
  const refused = (reason: string): ConfigPlan => ({ status: "refused", edits: [], refusals: [...refusals, reason], notes })
  if (/["']@medusajs\/dashboard(\/[a-z]+)?["']/.test(text)) {
    return refused("medusa-config already references @medusajs/dashboard (alias or override); remove it first")
  }
  const { source, checker, diagnostics } = configTree(text, { fileName, ts })
  if (diagnostics.length) return refused("medusa-config contains syntax errors or conflicting bindings")
  const symbol = (node: TypeScript.Node) => checker.getSymbolAtLocation(node)
  function unwrap(node: TypeScript.Expression): TypeScript.Expression
  function unwrap(node: TypeScript.Expression | undefined): TypeScript.Expression | undefined
  function unwrap(node: TypeScript.Expression | undefined): TypeScript.Expression | undefined {
    while (node && (ts.isParenthesizedExpression(node) || ts.isAsExpression(node)
      || ts.isSatisfiesExpression?.(node) || ts.isNonNullExpression(node))) node = node.expression
    return node
  }
  const propertyName = (node: TypeScript.ObjectLiteralElementLike) => {
    if (!node.name) return null
    const name = ts.isComputedPropertyName(node.name) ? node.name.expression : node.name
    if (ts.isIdentifier(name) && !ts.isComputedPropertyName(node.name)) return name.text
    if (ts.isStringLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name)) return name.text
    return null
  }
  const ambiguous = (object: TypeScript.ObjectLiteralExpression) => object.properties.some((node) => ts.isSpreadAssignment(node)
    || node.name && ts.isComputedPropertyName(node.name) && propertyName(node) === null)
  const fromHelper = (node: TypeScript.Node | undefined) => node && ts.isStringLiteral(node) && node.text === HELPER_SOURCE
  const isRequire = (node: TypeScript.Node | undefined) => node && ts.isCallExpression(node) && ts.isIdentifier(node.expression)
    && node.expression.text === "require" && node.arguments.length === 1 && fromHelper(node.arguments[0])
  const bindingKey = (name: TypeScript.PropertyName | TypeScript.BindingName): string | undefined =>
    ts.isIdentifier(name) || ts.isStringLiteral(name) ? name.text : undefined
  const helpers: HelperBinding[] = []
  const addHelper = (name: TypeScript.BindingName, namespace = false, initializedAt = 0) => {
    if (ts.isIdentifier(name)) helpers.push({ name, symbol: symbol(name), namespace, initializedAt })
  }
  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement) && fromHelper(statement.moduleSpecifier)) {
      const clause = statement.importClause
      if (!clause || clause.isTypeOnly) continue
      const bindings = clause.namedBindings
      // Only native .mjs proves ES-module evaluation. TypeScript/CommonJS emit
      // preserves an import's source position, so .ts/.js bindings are ordered.
      const initializedAt = fileName.endsWith(".mjs") ? 0 : statement.getEnd()
      if (bindings && ts.isNamespaceImport(bindings)) addHelper(bindings.name, true, initializedAt)
      if (bindings && ts.isNamedImports(bindings)) {
        for (const element of bindings.elements) {
          if (!element.isTypeOnly && bindingKey(element.propertyName ?? element.name) === HELPER) addHelper(element.name, false, initializedAt)
        }
      }
    }
    if (ts.isImportEqualsDeclaration(statement) && !statement.isTypeOnly
      && ts.isExternalModuleReference(statement.moduleReference) && fromHelper(statement.moduleReference.expression)) {
      addHelper(statement.name, true, statement.getEnd())
    }
    if (ts.isVariableStatement(statement) && statement.declarationList.flags & ts.NodeFlags.Const) {
      for (const declaration of statement.declarationList.declarations) {
        if (isRequire(declaration.initializer)) {
          if (ts.isObjectBindingPattern(declaration.name)) {
            for (const element of declaration.name.elements) {
              if (!element.dotDotDotToken && !element.initializer && bindingKey(element.propertyName ?? element.name) === HELPER) addHelper(element.name, false, declaration.getEnd())
            }
          } else addHelper(declaration.name, true, declaration.getEnd())
        } else if (declaration.initializer && ts.isPropertyAccessExpression(declaration.initializer)
          && declaration.initializer.name.text === HELPER && isRequire(declaration.initializer.expression)) {
          addHelper(declaration.name, false, declaration.getEnd())
        }
      }
    }
  }
  // An unresolved package can suppress TypeScript's import/local conflict
  // diagnostic. Count local declarations as well before reusing a helper.
  const localNames: string[] = []
  const bindingNames = (name: TypeScript.BindingName): void => {
    if (ts.isIdentifier(name)) localNames.push(name.text)
    else for (const element of name.elements) {
      if (!ts.isOmittedExpression(element)) bindingNames(element.name)
    }
  }
  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement) && statement.importClause) {
      const clause = statement.importClause
      if (clause.name) bindingNames(clause.name)
      if (clause.namedBindings) {
        if (ts.isNamespaceImport(clause.namedBindings)) bindingNames(clause.namedBindings.name)
        else for (const element of clause.namedBindings.elements) bindingNames(element.name)
      }
    } else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) bindingNames(declaration.name)
    } else if ((ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)
      || ts.isEnumDeclaration(statement) || ts.isImportEqualsDeclaration(statement)) && statement.name) bindingNames(statement.name)
  }
  if (helpers.some((helper) => localNames.filter((name) => name === helper.name.text).length !== 1)) {
    return refused("helper binding conflicts with another local declaration")
  }
  const helperFor = (node: TypeScript.Expression) => {
    node = unwrap(node)
    return helpers.find((helper) => helper.namespace
      ? ts.isPropertyAccessExpression(node) && node.name.text === HELPER && symbol(node.expression) === helper.symbol
      : ts.isIdentifier(node) && symbol(node) === helper.symbol)
  }
  const calls: TypeScript.CallExpression[] = []
  const visit = (node: TypeScript.Node): void => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "defineConfig") calls.push(node)
    ts.forEachChild(node, visit)
  }
  visit(source)
  if (calls.length !== 1) return refused(`expected one defineConfig(...) call, found ${calls.length}`)
  const arg = unwrap(calls[0].arguments[0])
  if (!arg || !ts.isObjectLiteralExpression(arg)) return refused("defineConfig is not called with an object literal")
  if (ambiguous(arg)) return refused("top-level spreads and dynamic option names are ambiguous; use explicit options before installing")
  const admins = arg.properties.filter((node) => propertyName(node) === "admin")
  if (admins.length > 1) return refused("several admin options can override the dashboard selection")
  const [admin] = admins
  if (admin && !ts.isPropertyAssignment(admin) && !ts.isShorthandPropertyAssignment(admin)) return refused("the admin option is not a plain property")
  const original = admin && (ts.isShorthandPropertyAssignment(admin) ? admin.name : admin.initializer)
  let effective = unwrap(original)
  const seen = new Set<TypeScript.VariableDeclaration>()
  while (effective && ts.isIdentifier(effective)) {
    const binding = admin && ts.isShorthandPropertyAssignment(admin) && effective === admin.name
      ? checker.getShorthandAssignmentValueSymbol(admin) : symbol(effective)
    const declaration = binding?.valueDeclaration
    if (!declaration || !ts.isVariableDeclaration(declaration) || !declaration.initializer) break
    if (seen.has(declaration)) return refused("cyclic admin bindings cannot be resolved safely")
    seen.add(declaration)
    if (!(declaration.parent.flags & ts.NodeFlags.Const)) return refused("mutable admin bindings cannot be resolved safely")
    effective = unwrap(declaration.initializer)
  }
  // Runtime require bindings and potentially CommonJS-emitted imports are not
  // hoisted. A function may run before a textually earlier binding initializes;
  // only native .mjs imports prove availability independent of execution order.
  const insideFunction = (node: TypeScript.Node): boolean => {
    for (let parent = node.parent; parent; parent = parent.parent) {
      if (ts.isFunctionLike(parent)) return true
    }
    return false
  }
  const available = (helper: HelperBinding, call: TypeScript.Node) => !helper.initializedAt
    || helper.initializedAt < call.getStart(source) && !insideFunction(call)
  const edits: TextEdit[] = []
  const configuredCall = effective && ts.isCallExpression(effective) ? effective : undefined
  const configuredHelper = configuredCall && helperFor(configuredCall.expression)
  if (configuredHelper && configuredCall) {
    const effective = configuredCall
    if (!available(configuredHelper, effective) || !available(configuredHelper, calls[0])) {
      return refused("helper initialization order cannot be verified; move the helper before a top-level defineConfig or configure admin manually")
    }
    if (ejected === undefined) return { status: "already-configured", edits: [], refusals, notes }
    const options = unwrap(effective.arguments[1])
    if (options && !ts.isObjectLiteralExpression(options)) return refused("helper options are not an object literal; update ejected manually")
    if (effective.arguments.length > 2 || options && ambiguous(options)) return refused("ambiguous helper options; update ejected manually")
    const selections = options?.properties.filter((node) => propertyName(node) === "ejected") ?? []
    if (selections.length > 1) return refused("several ejected options; update ejected manually")
    const [selection] = selections
    const selectedValue = selection && ts.isPropertyAssignment(selection) ? unwrap(selection.initializer) : undefined
    if (selectedValue && ts.isStringLiteral(selectedValue) && selectedValue.text === ejected) return { status: "already-configured", edits: [], refusals, notes }
    // Editing a shared binding could change unrelated consumers. Only a direct
    // admin wrapper is rewritten automatically.
    if (seen.size) return refused("admin uses a shared helper binding; update its ejected option manually")
    if (selection) {
      if (!ts.isPropertyAssignment(selection)) return refused("ejected is not a plain option; update it manually")
      edits.push({ start: selection.initializer.getStart(source), end: selection.initializer.getEnd(), text: JSON.stringify(ejected) })
    } else if (options) {
      edits.push({ start: options.getStart(source) + 1, end: options.getStart(source) + 1, text: ` ejected: ${JSON.stringify(ejected)},` })
    } else if (effective.arguments.length === 1) {
      const at = effective.arguments[0].getEnd()
      edits.push({ start: at, end: at, text: optionsLiteral(ejected) })
    } else return refused("helper has no admin argument; update ejected manually")
  } else {
    const containsHelper = (node: TypeScript.Node): boolean => (ts.isExpression(node) && !!helperFor(node)) || !!ts.forEachChild(node, containsHelper)
    if (effective && helpers.length && (!ts.isObjectLiteralExpression(effective)
      || effective.properties.some((property) => ts.isSpreadAssignment(property))
      || containsHelper(effective))) {
      return refused("admin may already use the dashboard helper through an opaque expression; configure its selection manually to avoid wrapping it twice")
    }
    const inScope = checker.getSymbolsInScope(arg, ts.SymbolFlags.Value | ts.SymbolFlags.Alias)
    const helper = helpers.find((candidate) => candidate.symbol !== undefined && inScope.includes(candidate.symbol) && available(candidate, calls[0]))
    let helperName = HELPER
    if (helper) helperName = helper.name.text + (helper.namespace ? `.${HELPER}` : "")
    else {
      let conflict = false
      const check = (node: TypeScript.Node): void => {
        if (ts.isIdentifier(node) && node.text === HELPER) conflict = true
        ts.forEachChild(node, check)
      }
      check(source)
      if (helpers.length || conflict) return refused("helper binding conflicts or is unavailable at defineConfig; configure admin manually")
      const hasImports = ts.isExternalModule(source) || fileName.endsWith(".mjs")
      const line = hasImports
        ? `import { ${HELPER} } from "${HELPER_SOURCE}"\n`
        : `const { ${HELPER} } = require("${HELPER_SOURCE}")\n`
      // Preserve a shebang and directive prologue (notably CommonJS strict mode).
      let at = text.startsWith("#!") ? text.indexOf("\n") + 1 : 0
      for (const statement of source.statements) {
        if (!ts.isExpressionStatement(statement) || !ts.isStringLiteral(statement.expression)) break
        at = statement.getEnd()
      }
      edits.push({ start: at, end: at, text: (at && text[at - 1] !== "\n" ? "\n" : "") + line })
    }
    const options = optionsLiteral(ejected)
    if (admin && original) {
      if (ts.isShorthandPropertyAssignment(admin)) {
        edits.push({ start: admin.getStart(source), end: admin.getEnd(), text: `admin: ${helperName}(admin${options})` })
      } else {
        edits.push({ start: original.getStart(source), end: original.getStart(source), text: `${helperName}(` })
        edits.push({ start: original.getEnd(), end: original.getEnd(), text: `${options})` })
      }
    } else {
      const at = arg.getStart(source) + 1
      edits.push({ start: at, end: at, text: `\n  admin: ${helperName}({}${options}),` })
    }
  }
  const next = applyEdits(text, edits)
  if (configTree(next, { fileName, ts }).diagnostics.length) return refused("edited configuration contains syntax errors or conflicting bindings")
  if (/auth-(google|github)|authMethodsPerActor/.test(text)) notes.push(
    "OAuth providers are configured. Native SSO integration and feature gates are retained; Enterprise backend modules require a valid Medusa commercial agreement."
  )
  return { status: "planned", edits, refusals, notes }
}

export function applyEdits(text: string, edits: readonly TextEdit[]): string {
  return [...edits]
    .sort((a, b) => b.start - a.start || b.end - a.end)
    .reduce((out, e) => out.slice(0, e.start) + e.text + out.slice(e.end), text)
}

/**
 * Plans the installation in `projectDir`. Writes only when `write` is true and
 * every check passed.
 */
export function install({ projectDir, write = false, ejected, packageRoot = PACKAGE_ROOT }: InstallOptions): InstallReport {
  const report: InstallReport = { projectDir, write, config: null, status: null, refusals: [], notes: [], inventory: null }
  if (!fs.existsSync(path.join(projectDir, "package.json"))) {
    throw new Error(`${projectDir} has no package.json`)
  }
  const packageJson = dashboardPackage(readJson(path.join(packageRoot, "package.json")))
  const srcDir = ejected ? path.resolve(projectDir, ejected, "src") : path.join(packageRoot, "src")
  report.inventory = buildInventory({ projectDir, packageJson, srcDir })
  for (const row of report.inventory.blocking) {
    report.refusals.push(`${row.name}: ${row.status} (expected ${row.expected ?? "any"}, installed ${row.installed ?? "none"})`)
  }
  if (fs.existsSync(path.join(projectDir, "node_modules/@medusajs/rbac/package.json"))) {
    report.notes.push(
      "@medusajs/rbac is installed. Native permission gates are retained; its backend module requires a valid Medusa commercial agreement."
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
