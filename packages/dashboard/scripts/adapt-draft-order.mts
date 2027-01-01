// Adapts the MIT admin bundle of @medusajs/draft-order 2.25.9 to the community
// fork of the dashboard. The pages stay the upstream pages; only the points
// where the bundle meets the dashboard change:
//   - native permission hooks, guards and route metadata remain unchanged;
//   - the module-level js-sdk client is replaced by the client of the current
//     commerce space (`useCommerceSpace` in hooks and components,
//     `commerceSpaceOfRequest` in the loader), so a draft opened under /b2b
//     calls the B2B routes;
//   - query keys go through the space's `scope`, so B2C and B2B drafts never
//     share a cache entry. Invalidations keep the public key: it is a prefix
//     of the scoped keys, so it refreshes the drafts of both spaces;
//   - absolute links to drafts, orders, customers and promotions stay inside
//     the current space;
// B2B draft routes belong to Core; this adapter retains the native B2C pages.
// Anything outside these rules stops the run.
//
// Usage: node adapt-draft-order.mjs <upstream index.mjs> <package dir>

import * as ts from "typescript"
import { scanTree } from "./license-scope.mts"
import { readJson, record, stringField } from "./tool-data.mts"

interface Edit { start: number; end: number; text: string }

import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"

const UPSTREAM = {
  name: "@medusajs/draft-order",
  version: "2.25.9",
  license: "MIT",
  entry: ".medusa/server/src/admin/index.mjs",
  sha256: "5010a6cc29d051e7247452bf2b0e013002121762f74c0b11e6cd9d5922215e9c",
}
const OUTPUT = "src/extensions/draft-order/admin.mjs"
const SOURCE_MANIFEST = "upstream/draft-order.json"

const [inputFile, pkgDir] = process.argv.slice(2)
if (!inputFile || !pkgDir) {
  console.error("usage: adapt-draft-order.mjs <upstream index.mjs> <package dir>")
  process.exit(2)
}

const sha256 = (text: string) => crypto.createHash("sha256").update(text).digest("hex")
const input = fs.readFileSync(inputFile, "utf8")
if (sha256(input) !== UPSTREAM.sha256) {
  console.error(`unexpected input ${inputFile}: sha256 ${sha256(input)}`)
  process.exit(1)
}


const unresolved: string[] = []
const counts: Record<string, number> = {}
const count = (rule: string) => (counts[rule] = (counts[rule] ?? 0) + 1)
const fail = (sf: ts.SourceFile, node: ts.Node, why: string) => {
  const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf))
  unresolved.push(`${line + 1}: ${why}`)
}

const parse = (text: string) =>
  ts.createSourceFile("admin.mjs", text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS)

function walk(node: ts.Node, visit: (node: ts.Node) => boolean | void): void {
  if (visit(node) === false) return
  node.forEachChild((child) => walk(child, visit))
}

// Applies non-overlapping edits from the end of the text.
function apply(text: string, edits: Edit[]): string {
  const sorted = [...edits].sort((a, b) => b.start - a.start || b.end - a.end)
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].end > sorted[i - 1].start) {
      throw new Error(`overlapping edits at ${sorted[i].start}`)
    }
  }
  let out = text
  for (const e of sorted) out = out.slice(0, e.start) + e.text + out.slice(e.end)
  return out
}

// Range of a whole statement with its line, when it stands alone on it.
function statementRange(sf: ts.SourceFile, node: ts.Node) {
  const text = sf.text
  let start = node.getStart(sf)
  while (start > 0 && (text[start - 1] === " " || text[start - 1] === "\t")) start--
  let end = node.getEnd()
  if (text[end] === "\n") end++
  return { start, end }
}

// Range of an object property with its separating comma.
function propertyRange(sf: ts.SourceFile, prop: ts.ObjectLiteralElementLike) {
  if (!ts.isObjectLiteralExpression(prop.parent)) throw new Error("property has no object literal parent")
  const list = prop.parent.properties
  const i = list.indexOf(prop)
  if (list.length === 1) return { start: prop.getStart(sf), end: prop.getEnd() }
  if (i < list.length - 1) return { start: prop.getStart(sf), end: list[i + 1].getStart(sf) }
  return { start: list[i - 1].getEnd(), end: prop.getEnd() }
}

const nameOf = (prop: ts.ObjectLiteralElementLike) =>
  prop.name && (ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name))
    ? prop.name.text
    : undefined

// The filter object of a `queryClient.invalidateQueries(...)` call.
const isInvalidationArgument = (obj: ts.Node) =>
  ts.isObjectLiteralExpression(obj) &&
  ts.isCallExpression(obj.parent) &&
  obj.parent.arguments[0] === obj &&
  ts.isPropertyAccessExpression(obj.parent.expression) &&
  obj.parent.expression.name.text === "invalidateQueries"

// A reference to a binding, not a property name or a declaration name.
function isReference(id: ts.Identifier): boolean {
  const p = id.parent
  if (ts.isPropertyAccessExpression(p) && p.name === id) return false
  if (ts.isPropertyAssignment(p) && p.name === id) return false
  if (ts.isVariableDeclaration(p) && p.name === id) return false
  if (ts.isBindingElement(p) && (p.name === id || p.propertyName === id)) return false
  if (ts.isParameter(p) && p.name === id) return false
  if ((ts.isFunctionDeclaration(p) || ts.isFunctionExpression(p)) && p.name === id) return false
  if (ts.isImportSpecifier(p) || ts.isImportClause(p)) return false
  return true
}

// The function a top-level declaration defines, unwrapping forwardRef/memo.
function topLevelFunction(statement: ts.Statement): { name: string | undefined; fn: ts.FunctionDeclaration | ts.FunctionExpression | ts.ArrowFunction | null } | null {
  if (ts.isFunctionDeclaration(statement)) {
    return { name: statement.name?.text, fn: statement }
  }
  if (!ts.isVariableStatement(statement)) return null
  const decls = statement.declarationList.declarations
  if (decls.length !== 1 || !ts.isIdentifier(decls[0].name)) return null
  let init = decls[0].initializer
  while (
    init &&
    ts.isCallExpression(init) &&
    /^(forwardRef|memo|React\.forwardRef|React\.memo)$/.test(init.expression.getText()) &&
    init.arguments.length >= 1
  ) {
    init = init.arguments[0]
  }
  if (init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init))) {
    return { name: decls[0].name.text, fn: init }
  }
  return { name: decls[0].name.text, fn: null }
}

const LINK_PAGE = /^\/(draft-orders|orders|customers|promotions|price-lists)(?=[/?#]|$)/
const isComponentOrHook = (name: string | undefined) => /^(use[A-Z]|[A-Z])/.test(name ?? "")

// Pass 1: retain native permissions; adapt sdk, query keys, links and loader.
function pass1(text: string): string {
  const sf = parse(text)
  const edits: Edit[] = []
  const hooksImported = new Set<string>()

  for (const st of sf.statements) {
    if (ts.isImportDeclaration(st)) {
      if (!ts.isStringLiteral(st.moduleSpecifier)) { fail(sf, st, "unexpected nonliteral import"); continue }
      const from = st.moduleSpecifier.text
      if (from === "@medusajs/dashboard/hooks") {
        const bindings = st.importClause?.namedBindings
        const names = bindings && ts.isNamedImports(bindings) ? bindings.elements.map((e) => e.name.text) : []
        if ([...names].sort().join(",") !== "PermissionGuard,useDate,usePermissions") {
          fail(sf, st, `unexpected dashboard hooks import: ${names}`)
        }
        edits.push({ ...statementRange(sf, st), text: "/*HOOKS_IMPORT*/\n" })
        count("import:dashboard-hooks")
      } else if (from === "@medusajs/js-sdk") {
        edits.push({ ...statementRange(sf, st), text: "" })
        count("import:js-sdk")
      }
      continue
    }

    // Module-level client and its configuration.
    if (ts.isVariableStatement(st)) {
      const decls = st.declarationList.declarations
      const name = decls.length === 1 && ts.isIdentifier(decls[0].name) ? decls[0].name.text : ""
      if (/^(backendUrl|authType|jwtTokenStorageKey)$/.test(name)) {
        edits.push({ ...statementRange(sf, st), text: "" })
        count("sdk:config")
        continue
      }
      if (name === "sdk") {
        const init = decls[0].initializer
        if (!init || !ts.isNewExpression(init) || init.expression.getText() !== "Medusa") {
          fail(sf, st, "sdk is not the js-sdk client")
        }
        edits.push({ ...statementRange(sf, st), text: "" })
        count("sdk:client")
        continue
      }
    }

    const top = topLevelFunction(st)
    const needs = { sdk: false, scope: false, spacePath: false }
    const fnEdits: Edit[] = []


    walk(st, (node) => {
      // Free sdk references.
      if (ts.isIdentifier(node) && node.text === "sdk" && isReference(node)) {
        needs.sdk = true
      }
      // Invalidations keep the public key, which matches both spaces.
      if (
        (ts.isPropertyAssignment(node) || ts.isShorthandPropertyAssignment(node)) &&
        nameOf(node) === "queryKey" &&
        isInvalidationArgument(node.parent)
      ) {
        count("space:public-invalidation")
        return false
      }
      // Query keys go through the space.
      if (ts.isPropertyAssignment(node) && nameOf(node) === "queryKey") {
        needs.scope = true
        const v = node.initializer
        fnEdits.push({ start: v.getStart(sf), end: v.getStart(sf), text: "scope(" })
        fnEdits.push({ start: v.getEnd(), end: v.getEnd(), text: ")" })
        count("space:query-key")
        // The key itself has no nested query key.
        return false
      }
      if (ts.isShorthandPropertyAssignment(node) && node.name.text === "queryKey") {
        needs.scope = true
        fnEdits.push({ start: node.getStart(sf), end: node.getEnd(), text: "queryKey: scope(queryKey)" })
        count("space:query-key")
        return false
      }
      // Absolute links inside components.
      const literalText = ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)
        ? node.text
        : ts.isTemplateExpression(node)
          ? node.head.text
          : undefined
      if (literalText !== undefined && LINK_PAGE.test(literalText)) {
        if (ts.isPropertyAssignment(node.parent) && /^(path|nested)$/.test(nameOf(node.parent) ?? "")) {
          // Route and menu definitions stay native; the router mirrors them.
          return false
        }
        needs.spacePath = true
        fnEdits.push({ start: node.getStart(sf), end: node.getStart(sf), text: "spacePath(" })
        fnEdits.push({ start: node.getEnd(), end: node.getEnd(), text: ")" })
        count("space:link")
        return false
      }
      if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "queryClient") {
        const call = node.parent
        const arg = ts.isCallExpression(call) ? call.arguments[0] : undefined
        if (
          node.name.text !== "invalidateQueries" ||
          !arg ||
          !ts.isObjectLiteralExpression(arg) ||
          !arg.properties.some((p) => nameOf(p) === "queryKey")
        ) {
          fail(sf, node, `queryClient.${node.name.text} is not adapted`)
        }
      }
    })

    if (!needs.sdk && !needs.scope && !needs.spacePath) {
      edits.push(...fnEdits)
      continue
    }
    if (!top || !top.fn) {
      fail(sf, st, "space binding needed outside a function")
      continue
    }
    if (!top.fn.body || !ts.isBlock(top.fn.body)) {
      fail(sf, top.fn, `${top.name} has an expression body`)
      continue
    }
    const open = top.fn.body.getStart(sf) + 1
    if (top.name === "loader" && ts.isFunctionDeclaration(top.fn)) {
      // async function loader({ params }) -> ({ params, request })
      const param = top.fn.parameters[0]
      if (
        top.fn.parameters.length !== 1 ||
        !ts.isObjectBindingPattern(param.name) ||
        param.name.elements.map((e) => e.name.getText()).join(",") !== "params" ||
        needs.scope ||
        needs.spacePath
      ) {
        fail(sf, top.fn, "unexpected loader shape")
        continue
      }
      edits.push(...fnEdits)
      edits.push({ start: param.name.getStart(sf), end: param.name.getEnd(), text: "{ params, request }" })
      edits.push({ start: open, end: open, text: "\n  const { sdk } = commerceSpaceOfRequest(request);" })
      hooksImported.add("commerceSpaceOfRequest")
      count("space:loader")
      continue
    }
    if (!isComponentOrHook(top.name)) {
      fail(sf, st, `${top.name} needs the space but is not a hook or a component`)
      continue
    }
    const space = [needs.sdk && "sdk", needs.scope && "scope"].filter(Boolean)
    let inject = ""
    if (space.length) {
      inject += `\n  const { ${space.join(", ")} } = useCommerceSpace();`
      hooksImported.add("useCommerceSpace")
    }
    if (needs.spacePath) {
      inject += "\n  const spacePath = useSpacePath();"
      hooksImported.add("useSpacePath")
    }
    edits.push(...fnEdits)
    edits.push({ start: open, end: open, text: inject })
    count("space:binding")
  }

  for (const rule of ["import:dashboard-hooks", "import:js-sdk", "sdk:client", "space:loader"]) {
    if (counts[rule] !== 1) unresolved.push(`${rule} matched ${counts[rule] ?? 0} times, expected 1`)
  }
  const names = [
    "useCommerceSpace",
    "useSpacePath",
    "commerceSpaceOfRequest",
  ].filter((n) => hooksImported.has(n))
  const out = apply(text, edits)
  return out.replace(
    "/*HOOKS_IMPORT*/\n",
    `import { ${["usePermissions", "PermissionGuard", "useDate", ...names].join(", ")} } from "@medusajs/dashboard/hooks";\n`
  )
}

// Pass 3: what must hold on the result.
function check(text: string): void {
  const sf = parse(text)
  const host = ts.createCompilerHost({ allowJs: true })
  host.getSourceFile = (name) => name === "admin.mjs" ? sf : undefined
  const program = ts.createProgram(["admin.mjs"], { allowJs: true, noLib: true, noResolve: true }, host)
  const diagnostics = program.getSyntacticDiagnostics(sf)
  for (const d of diagnostics) unresolved.push(`syntax: ${ts.flattenDiagnosticMessageText(d.messageText, "\n")}`)
  walk(sf, (node) => {
    if (ts.isIdentifier(node) && /^Medusa$/.test(node.text) && isReference(node)) {
      fail(sf, node, `${node.text} is left`)
    }
  })
  // Every sdk reference is bound inside its function.
  for (const st of sf.statements) {
    let free = false
    walk(st, (node) => {
      if (ts.isIdentifier(node) && node.text === "sdk" && isReference(node)) free = true
    })
    if (free && !/const \{ (sdk|sdk, scope) \} = (useCommerceSpace\(\)|commerceSpaceOfRequest\(request\))/.test(st.getText(sf))) {
      fail(sf, st, "sdk reference without a space client")
    }
  }
}

let out = pass1(input)

check(out)

const header = `// Adapted from ${UPSTREAM.name} ${UPSTREAM.version} (${UPSTREAM.license}),
// ${UPSTREAM.entry}, sha256 ${UPSTREAM.sha256}.
// Copyright (c) 2021 Medusajs. MIT License: see LICENSE and NOTICE.md at the
// package root.
// Generated by scripts/adapt-draft-order.mjs; do not edit:
// rerun the tool. Rules and counts are in upstream/draft-order.json.
`
out = header + out

if (unresolved.length) {
  console.error(unresolved.join("\n"))
  process.exit(1)
}

const outFile = path.join(pkgDir, OUTPUT)
fs.mkdirSync(path.dirname(outFile), { recursive: true })
fs.writeFileSync(outFile, out)
const scan = scanTree(path.dirname(outFile))
if (scan.length) {
  fs.rmSync(outFile)
  console.error(JSON.stringify(scan, null, 2))
  process.exit(1)
}
const provenance = {
  upstream: { ...UPSTREAM },
  output: { path: OUTPUT, sha256: sha256(out) },
  tool: "scripts/adapt-draft-order.mjs",
  rules: {
    "import:dashboard-hooks": "native usePermissions/PermissionGuard retained; commerce space hooks added",
    "import:js-sdk": "module-level js-sdk import removed",
    "sdk:config": "backend URL and auth configuration of the module client removed",
    "sdk:client": "module-level js-sdk client removed",
    "space:binding": "sdk/scope/spacePath of the current space bound at the start of the hook or component",
    "space:query-key": "queryKey wrapped by the space scope",
    "space:public-invalidation": "invalidateQueries keeps the public queryKey, a prefix of the keys of both spaces",
    "space:link": "absolute link to drafts, orders, customers, promotions or price lists kept in the space",
    "space:loader": "loader client taken from the request space",
  },
  counts,
  scan: { tool: "scripts/license-scope.mjs scanTree", findings: scan.length },
}
// Rebuilding must never rewrite the tracked provenance contract.
const expected = record(readJson(path.join(pkgDir, SOURCE_MANIFEST)), "draft order provenance")
const expectedOutput = record(expected.output, "draft order output")
if (stringField(expectedOutput.sha256, "draft order output hash") !== provenance.output.sha256) {
  fs.rmSync(outFile)
  throw new Error("adapted draft-order does not match the fixed provenance output hash")
}
console.log(JSON.stringify({ output: provenance.output, counts }, null, 2))
