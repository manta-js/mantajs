import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import fs from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { test } from "node:test"

import ts from "typescript"
import { json, record, string, defined } from "./helpers.mts"
import config from "../config/index.mts"
import { tmpDir, write } from "./helpers.mts"

const require = createRequire(import.meta.url)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const upstreamRoot = path.dirname(require.resolve("@medusajs/draft-order/package.json"))
const installed = path.join(upstreamRoot, ".medusa/server/src/admin/index.mjs")
const digest = (file: string) => createHash("sha256").update(fs.readFileSync(file)).digest("hex")
const rawProvenance = record(json(fs.readFileSync(path.join(root, "upstream/draft-order.json"), "utf8")))
const output = record(rawProvenance.output)
const provenance = { ...rawProvenance, upstream: record(rawProvenance.upstream), output: { path: string(output.path), sha256: string(output.sha256) } }

test("the Draft adaptation accepts the actual native 2.25.9 admin bundle", async () => {
  assert.equal(record(json(fs.readFileSync(path.join(upstreamRoot, "package.json"), "utf8"))).version, "2.25.9")
  const plugin = config.b2bDraftOrderVitePlugin({ dir: root, mode: "source" })
  const resolved = await plugin.resolveId.call({ resolve: async () => ({ id: installed }) }, config.DRAFT_ORDER_ADMIN, undefined, {})
  assert.equal(resolved, path.join(root, provenance.output.path))
  assert.equal(provenance.upstream.version, "2.25.9")
  assert.equal(provenance.upstream.sha256, digest(installed))
  assert.equal(provenance.output.sha256, digest(string(resolved)))
})

test("the Draft adaptation rejects a modified native admin bundle", async (t) => {
  const dir = tmpDir(t)
  const changed = write(dir, "index.mjs", fs.readFileSync(installed, "utf8") + "\n// changed\n")
  const plugin = config.b2bDraftOrderVitePlugin({ dir: root, mode: "source" })
  await assert.rejects(plugin.resolveId.call({ resolve: async () => ({ id: changed }) }, config.DRAFT_ORDER_ADMIN, undefined, {}), /is not the admin bundle/)
})

const parse = (file: string) => ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS)
const upstream = parse(installed)
const adapted = parse(path.join(root, provenance.output.path))
const imports = (sf: ts.SourceFile) => sf.statements.filter(ts.isImportDeclaration).map((node): [string, string | undefined] => { assert.ok(ts.isStringLiteral(node.moduleSpecifier)); return [node.moduleSpecifier.text, node.importClause?.getText(sf)] })
const declaration = (sf: ts.SourceFile, name: string) => sf.statements.find((node) => ts.isVariableStatement(node) && node.declarationList.declarations.some((decl) => decl.name.getText(sf) === name))?.getText(sf)
function routePaths(sf: ts.SourceFile) {
  const paths: string[] = []
  const visit = (node: ts.Node) => {
    if (ts.isPropertyAssignment(node) && node.name.getText(sf) === "path" && ts.isStringLiteral(node.initializer)) paths.push(node.initializer.text)
    node.forEachChild(visit)
  }
  visit(sf)
  return paths.sort()
}

test("native Draft route exports, paths, creation page and modal provider remain intact", () => {
  assert.deepEqual(adapted.statements.filter(ts.isExportDeclaration).map((node) => node.getText(adapted)), upstream.statements.filter(ts.isExportDeclaration).map((node) => node.getText(upstream)))
  assert.deepEqual(routePaths(adapted), routePaths(upstream))
  for (const name of ["Create", "RouteModalProviderContext", "RouteModalProvider"]) {
    assert.ok(declaration(upstream, name), `Missing native declaration ${name}`)
    assert.equal(declaration(adapted, name), declaration(upstream, name))
  }
  assert.ok(!fs.readFileSync(path.join(root, provenance.output.path), "utf8").includes("useSpaceDraftCreatePage"))
})

test("only the documented SDK and Dashboard hooks imports change; native asset imports remain", () => {
  const replaced = new Set(["@medusajs/dashboard/hooks", "@medusajs/js-sdk"])
  assert.deepEqual(imports(adapted).filter(([name]) => !replaced.has(name)), imports(upstream).filter(([name]) => !replaced.has(name)))
  const hooks = imports(adapted).find(([name]) => name === "@medusajs/dashboard/hooks")
  assert.ok(hooks)
  assert.equal(hooks[1], "{ usePermissions, PermissionGuard, useDate, useCommerceSpace, useSpacePath, commerceSpaceOfRequest }")
  assert.deepEqual(imports(adapted).filter(([name]) => name.startsWith(".")), imports(upstream).filter(([name]) => name.startsWith(".")))
})


test("the adaptation is reproducible from the pinned bundle and rejects different inputs", (t) => {
  const dir = tmpDir(t)
  write(dir, "scripts/license-scope.mjs", fs.readFileSync(path.join(root, "scripts/license-scope.mjs"), "utf8"))
  fs.mkdirSync(path.join(dir, "upstream"))
  const provenanceBytes = fs.readFileSync(path.join(root, "upstream/draft-order.json"), "utf8")
  write(dir, "upstream/draft-order.json", provenanceBytes)
  const tool = path.join(root, "scripts/adapt-draft-order.mjs")
  execFileSync(process.execPath, [tool, installed, dir])
  assert.equal(fs.readFileSync(path.join(dir, provenance.output.path), "utf8"), fs.readFileSync(path.join(root, provenance.output.path), "utf8"))
  assert.deepEqual(json(fs.readFileSync(path.join(dir, "upstream/draft-order.json"), "utf8")), provenance)
  assert.equal(fs.readFileSync(path.join(dir, "upstream/draft-order.json"), "utf8"), provenanceBytes, "generation preserves the fixed provenance bytes")
  const changed = write(dir, "changed.mjs", fs.readFileSync(installed, "utf8") + "\n// changed\n")
  assert.throws(() => execFileSync(process.execPath, [tool, changed, dir], { stdio: "pipe" }), /Command failed/)
})


test("Draft adaptation preserves every native permission call and route permission property", () => {
  const permissions = (sf: ts.SourceFile) => {
    const result: string[] = []
    const visit = (node: ts.Node) => {
      if (ts.isCallExpression(node) && /^(usePermissions|hasPermission|hasAllPermissions)$/.test(node.expression.getText(sf))) result.push(node.getText(sf))
      if (ts.isPropertyAssignment(node) && node.name.getText(sf) === "permissions") result.push(node.getText(sf))
      node.forEachChild(visit)
    }
    visit(sf)
    return result
  }
  assert.deepEqual(permissions(adapted), permissions(upstream))
  assert.match(fs.readFileSync(path.join(root, provenance.output.path), "utf8"), /jsx\w*\(PermissionGuard,/)
})
