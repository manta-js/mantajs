import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import fs from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { test } from "node:test"

import config from "../config/index.js"
import { tmpDir, write } from "./helpers.mjs"

const require = createRequire(import.meta.url)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const upstreamRoot = path.dirname(require.resolve("@medusajs/draft-order/package.json"))
const installed = path.join(upstreamRoot, ".medusa/server/src/admin/index.mjs")
const digest = (file) => createHash("sha256").update(fs.readFileSync(file)).digest("hex")
const provenance = JSON.parse(fs.readFileSync(path.join(root, "PROVENANCE/DRAFT_ORDER.json")))

test("the Draft adaptation accepts the actual native 2.23.1 admin bundle", async () => {
  assert.equal(JSON.parse(fs.readFileSync(path.join(upstreamRoot, "package.json"))).version, "2.23.1")
  const plugin = config.b2bDraftOrderVitePlugin({ dir: root })
  const resolved = await plugin.resolveId.call({ resolve: async () => ({ id: installed }) }, config.DRAFT_ORDER_ADMIN)
  assert.equal(resolved, path.join(root, provenance.output.path))
  assert.equal(provenance.upstream.version, "2.23.1")
  assert.equal(provenance.upstream.sha256, digest(installed))
  assert.equal(provenance.output.sha256, digest(resolved))
})

test("the Draft adaptation rejects a modified native admin bundle", async (t) => {
  const dir = tmpDir(t)
  const changed = write(dir, "index.mjs", fs.readFileSync(installed, "utf8") + "\n// changed\n")
  const plugin = config.b2bDraftOrderVitePlugin({ dir: root })
  await assert.rejects(plugin.resolveId.call({ resolve: async () => ({ id: changed }) }, config.DRAFT_ORDER_ADMIN), /is not the admin bundle/)
})

const ts = require("typescript")
const parse = (file) => ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS)
const upstream = parse(installed)
const adapted = parse(path.join(root, provenance.output.path))
const imports = (sf) => sf.statements.filter(ts.isImportDeclaration).map((node) => [node.moduleSpecifier.text, node.importClause?.getText(sf)])
const declaration = (sf, name) => sf.statements.find((node) => ts.isVariableStatement(node) && node.declarationList.declarations.some((decl) => decl.name.getText(sf) === name))?.getText(sf)
function routePaths(sf) {
  const paths = []
  const visit = (node) => {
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
  assert.equal(hooks[1], "{ usePermissions, PermissionGuard, useCommerceSpace, useSpacePath, commerceSpaceOfRequest }")
  assert.deepEqual(imports(adapted).filter(([name]) => name.startsWith(".")), imports(upstream).filter(([name]) => name.startsWith(".")))
})


test("the adaptation is reproducible from the pinned bundle and rejects different inputs", (t) => {
  const dir = tmpDir(t)
  write(dir, "scripts/license-scope.mjs", fs.readFileSync(path.join(root, "scripts/license-scope.mjs")))
  fs.mkdirSync(path.join(dir, "PROVENANCE"))
  const tool = path.join(root, "scripts/adapt-draft-order.mjs")
  execFileSync(process.execPath, [tool, installed, dir])
  assert.equal(fs.readFileSync(path.join(dir, provenance.output.path), "utf8"), fs.readFileSync(path.join(root, provenance.output.path), "utf8"))
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, "PROVENANCE/DRAFT_ORDER.json"))), provenance)
  const changed = write(dir, "changed.mjs", fs.readFileSync(installed, "utf8") + "\n// changed\n")
  assert.throws(() => execFileSync(process.execPath, [tool, changed, dir], { stdio: "pipe" }), /Command failed/)
})


test("Draft adaptation preserves every native permission call and route permission property", () => {
  const permissions = sf => {
    const result = []
    const visit = node => {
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
