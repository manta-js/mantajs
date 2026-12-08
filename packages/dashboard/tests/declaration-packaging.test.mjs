import assert from "node:assert/strict"
import { test } from "node:test"
import fs from "node:fs/promises"
import path from "node:path"
import os from "node:os"
import { createRequire } from "node:module"
import { execFileSync } from "node:child_process"
import { fileURLToPath } from "node:url"

const dashboard = fileURLToPath(new URL("../", import.meta.url))
const require = createRequire(import.meta.url)

test("declaration-only build resolves its CSS and preserves all existing runtime asset bytes", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "dashboard-declarations-"))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  for (const dir of ["scripts", "src", "src/exports", "dist", "node_modules"])
    await fs.mkdir(path.join(root, dir), { recursive: true })
  await fs.copyFile(path.join(dashboard, "scripts/build.mjs"), path.join(root, "scripts/build.mjs"))
  const typescript = path.dirname(path.dirname(require.resolve("typescript/bin/tsc")))
  await fs.symlink(typescript, path.join(root, "node_modules/typescript"), "dir")
  await fs.writeFile(path.join(root, "package.json"), '{"private":true,"type":"module"}')
  await fs.writeFile(path.join(root, "tsconfig.build.json"), JSON.stringify({ compilerOptions: { target: "ES2022", module: "ESNext", moduleResolution: "Bundler", declaration: true, emitDeclarationOnly: true, declarationDir: "dist/types", rootDir: "src", types: [] }, include: ["src/**/*.ts"] }))
  await fs.writeFile(path.join(root, "src/ambient.d.ts"), 'declare module "*.css" {}')
  await fs.writeFile(path.join(root, "src/app.ts"), 'import "./app.css"; export const marker = 1;')
  await fs.writeFile(path.join(root, "src/index.ts"), 'export * from "./app"; export default 1;')
  for (const name of ["components", "hooks", "lib"])
    await fs.writeFile(path.join(root, `src/exports/${name}.ts`), "export const value = 1;")
  const assets = { "app.js": "runtime-cjs-witness", "app.mjs": "runtime-esm-witness", "app.css": "body { color: red }", "font.woff2": "font-witness" }
  for (const [file, contents] of Object.entries(assets)) await fs.writeFile(path.join(root, "dist", file), contents)
  await fs.mkdir(path.join(root, "dist/types"))
  await fs.writeFile(path.join(root, "dist/types/stale.d.ts"), "stale declaration")
  execFileSync(process.execPath, [path.join(root, "scripts/build.mjs"), "--types-only"], { cwd: root, encoding: "utf8" })
  assert.match(await fs.readFile(path.join(root, "dist/types/app.d.ts"), "utf8"), /import "\.\.\/app\.css"/)
  await assert.rejects(fs.stat(path.join(root, "dist/types/stale.d.ts")), { code: "ENOENT" })
  for (const [file, contents] of Object.entries(assets)) assert.equal(await fs.readFile(path.join(root, "dist", file), "utf8"), contents)
})

test("virtual module declarations resolve real exported type names with skipLibCheck disabled", async t => {
  const ts = require("typescript")
  const text = await fs.readFile(path.join(dashboard, "src/module.d.ts"), "utf8")
  const source = ts.createSourceFile("module.d.ts", text, ts.ScriptTarget.Latest, true)
  const names = [], virtuals = []
  for (const module of source.statements) {
    if (!ts.isModuleDeclaration(module) || !module.body || !ts.isModuleBlock(module.body)) continue
    for (const statement of module.body.statements) {
      assert.ok(!ts.isImportDeclaration(statement), "relative imports inside ambient external modules are invalid TS2439")
      if (!ts.isVariableStatement(statement)) continue
      const type = statement.declarationList.declarations[0].type
      assert.ok(ts.isImportTypeNode(type))
      assert.equal(type.argument.literal.text, "./dashboard-app/types")
      names.push(type.qualifier.text)
      virtuals.push(module.name.text)
    }
  }
  assert.equal(names.length, 8)
  const definitions = ts.createSourceFile("types.ts", await fs.readFile(path.join(dashboard, "src/dashboard-app/types.ts"), "utf8"), ts.ScriptTarget.Latest, true)
  const exported = new Set(definitions.statements.filter(node => ts.isTypeAliasDeclaration(node) && node.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.ExportKeyword)).map(node => node.name.text))
  for (const name of names) assert.ok(exported.has(name), name)
  // Compile the actual ambient bytes. Isolate transitive React/SDK types with
  // witnesses for the eight real exported names, so errors cannot be hidden by
  // skipLibCheck or by the host application's dependency declarations.
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "dashboard-ambient-"))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  await fs.mkdir(path.join(root, "dashboard-app"))
  await fs.writeFile(path.join(root, "module.d.ts"), text)
  await fs.writeFile(path.join(root, "dashboard-app/types.ts"), names.map(name => `export type ${name} = { readonly witness: "${name}" };`).join("\n"))
  await fs.writeFile(path.join(root, "consumer.ts"), names.map((name, i) => `import value${i} from "${virtuals[i]}"; const proof${i}: { readonly witness: "${name}" } = value${i};`).join("\n"))
  const program = ts.createProgram([path.join(root, "module.d.ts"), path.join(root, "consumer.ts")], {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
    strict: true, noEmit: true, skipLibCheck: false, types: [],
  })
  const diagnostics = ts.getPreEmitDiagnostics(program)
  assert.deepEqual(diagnostics.map(d => `TS${d.code}: ${ts.flattenDiagnosticMessageText(d.messageText, "\n")}`), [])
})
