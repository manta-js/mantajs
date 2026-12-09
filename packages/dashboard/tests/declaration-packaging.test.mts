import assert from "node:assert/strict"
import { test } from "node:test"
import fs from "node:fs/promises"
import path from "node:path"
import os from "node:os"
import ts from "typescript"
import { execFileSync } from "node:child_process"
import { fileURLToPath } from "node:url"

const dashboard = fileURLToPath(new URL("../", import.meta.url))

test("declaration-only build resolves its CSS and preserves all existing runtime asset bytes", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "dashboard-declarations-"))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  for (const dir of ["scripts", "src", "src/exports", "dist", "node_modules"])
    await fs.mkdir(path.join(root, dir), { recursive: true })
  // Bootstrap from source, as a checkout without generated tools does.
  for (const dir of ["scripts", "config"]) await fs.cp(path.join(dashboard, dir), path.join(root, dir), {
    recursive: true, filter: source => !/\.(?:mjs|js|d\.ts)$/.test(source),
  })
  await fs.mkdir(path.join(root, "build"), { recursive: true })
  await fs.copyFile(path.join(dashboard, "build/ui-preset.cts"), path.join(root, "build/ui-preset.cts"))
  for (const file of ["tsconfig.tools.json", "tsconfig.tools.emit.json", "tsconfig.config.json", "tsconfig.config.emit.json"])
    await fs.copyFile(path.join(dashboard, file), path.join(root, file))
  await fs.rm(path.join(root, "node_modules"), { recursive: true })
  await fs.symlink(path.resolve(dashboard, "../../node_modules"), path.join(root, "node_modules"), "dir")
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
  await assert.rejects(fs.stat(path.join(root, "scripts/build.mjs")), { code: "ENOENT" })
  execFileSync(process.execPath, [path.join(root, "scripts/build.mts"), "--types-only"], { cwd: root, encoding: "utf8" })
  assert.ok((await fs.stat(path.join(root, "scripts/build.mjs"))).isFile(), "source bootstrap emits the runtime tools")
  assert.match(await fs.readFile(path.join(root, "dist/types/app.d.ts"), "utf8"), /import "\.\.\/app\.css"/)
  await assert.rejects(fs.stat(path.join(root, "dist/types/stale.d.ts")), { code: "ENOENT" })
  for (const [file, contents] of Object.entries(assets)) assert.equal(await fs.readFile(path.join(root, "dist", file), "utf8"), contents)
})

test("virtual module declarations resolve real exported type names with skipLibCheck disabled", async t => {
  const text = await fs.readFile(path.join(dashboard, "src/module.d.ts"), "utf8")
  const source = ts.createSourceFile("module.d.ts", text, ts.ScriptTarget.Latest, true)
  const names: string[] = [], virtuals: string[] = []
  for (const module of source.statements) {
    if (!ts.isModuleDeclaration(module) || !module.body || !ts.isModuleBlock(module.body)) continue
    for (const statement of module.body.statements) {
      assert.ok(!ts.isImportDeclaration(statement), "relative imports inside ambient external modules are invalid TS2439")
      if (!ts.isVariableStatement(statement)) continue
      const type = statement.declarationList.declarations[0].type
      assert.ok(type && ts.isImportTypeNode(type))
      assert.ok(ts.isLiteralTypeNode(type.argument) && ts.isStringLiteral(type.argument.literal))
      assert.ok(type.qualifier && ts.isIdentifier(type.qualifier))
      assert.equal(type.argument.literal.text, "./dashboard-app/types")
      names.push(type.qualifier.text)
      virtuals.push(module.name.text)
    }
  }
  assert.equal(names.length, 8)
  const definitions = ts.createSourceFile("types.ts", await fs.readFile(path.join(dashboard, "src/dashboard-app/types.ts"), "utf8"), ts.ScriptTarget.Latest, true)
  const exported = new Set(definitions.statements.filter(ts.isTypeAliasDeclaration).filter(node => node.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.ExportKeyword)).map(node => node.name.text))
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
