import assert from "node:assert/strict"
import fs from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { test } from "node:test"
import { defined } from "./helpers.mts"
import type { InlineConfig } from "vite"
import { build, stop } from "esbuild"
import { mergeConfig, optimizeDeps, resolveConfig } from "vite"
import ts from "typescript"
import config from "../config/index.mts"
import { assetBuildOptions } from "../scripts/build-options.mts"
import { tmpDir, write } from "./helpers.mts"

const require = createRequire(import.meta.url)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const nativeRoot = path.dirname(require.resolve("@medusajs/draft-order/package.json"))
const bare = (id: string) => !id.startsWith(".") && !id.startsWith("/") && !id.startsWith("virtual:")

// Read external imports from the same four-entry asset build as distribution,
// including lazy chunks. Classify their full browser closures independently of
// the configuration list, so adding a new transitive CJS module fails here.
async function inventory() {
  const emitted = await build({
    ...assetBuildOptions({ root, dist: path.join(root, "dist"),
      entryPoints: Object.fromEntries(Object.entries(config.ENTRIES).filter(([id]) => id !== "/css").map(([id, files]) => [id.slice(1) || "app", files.source])),
      plugins: [{ name: "drop-css", setup(builder) {
        builder.onLoad({ filter: /\.css$/ }, () => ({ contents: "", loader: "js" }))
      } }],
    }), format: "esm", splitting: true, write: false, metafile: true,
  })
  const dashboard = [...new Set(Object.values(defined(emitted.metafile).outputs).flatMap(out => out.imports.filter(i => i.external && bare(i.path)).map(i => i.path)))].sort()
  const draftFile = path.join(root, "src/extensions/draft-order/admin.mjs")
  const sf = ts.createSourceFile(draftFile, fs.readFileSync(draftFile, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS)
  const draft = [...new Set(sf.statements.filter(ts.isImportDeclaration).map(node => { assert.ok(ts.isStringLiteral(node.moduleSpecifier)); return node.moduleSpecifier.text }).filter(id => bare(id) && !id.startsWith("@medusajs/dashboard")))].sort()
  const result = []
  for (const [owner, directory, ids] of [["@mantajs/dashboard", root, dashboard], ["@medusajs/draft-order", nativeRoot, draft]] as const) {
    for (const id of ids) {
      const built = await build({ stdin: { contents: `export * from ${JSON.stringify(id)}`, resolveDir: directory },
        bundle: true, write: false, metafile: true, platform: "browser", format: "esm", conditions: ["browser", "development"], logLevel: "silent" })
      const cjs = Object.keys(defined(built.metafile).inputs).filter(file => defined(built.metafile).inputs[file].format === "cjs")
      if (cjs.length) result.push({ owner, id, cjs })
    }
  }
  return result
}

const needed = await inventory().finally(stop)
assert.ok(needed.some(row => row.cjs.some(file => file.includes("remove-accents"))), "Actual match-sorter closure must exercise the reported regression")
assert.ok(needed.some(row => row.cjs.some(file => file.includes("use-sync-external-store"))), "Actual Ariakit closure must exercise the original regression")
assert.ok(!needed.some(row => ["semver", "node:fs", "typescript", "postcss", "tailwindcss"].includes(row.id)), "CLI/build dependencies are outside the frontend graph")

for (const mode of ["source", "dist"] as const) {
  test(`${mode} selection optimizes every emitted frontend boundary with a CommonJS closure`, async t => {
    const project = tmpDir(t)
    write(project, "package.json", JSON.stringify({ type: "module" }))
    fs.mkdirSync(path.join(project, "node_modules/@mantajs"), { recursive: true })
    fs.mkdirSync(path.join(project, "node_modules/@medusajs"), { recursive: true })
    fs.symlinkSync(root, path.join(project, "node_modules/@mantajs/dashboard"), "dir")
    fs.symlinkSync(nativeRoot, path.join(project, "node_modules/@medusajs/draft-order"), "dir")
    for (const name of config.DEDUPE) {
      const target = path.join(project, "node_modules", name)
      fs.mkdirSync(path.dirname(target), { recursive: true })
      fs.symlinkSync(fs.realpathSync(path.join(root, "../../node_modules", name)), target, "dir")
    }
    const target = { mode, dir: path.join(project, "selected") }
    for (const files of Object.values(config.ENTRIES)) write(target.dir, files[mode === "dist" ? "dist" : "source"], "export default 1\n")
    const base: InlineConfig = { root: project, configFile: false, logLevel: "silent", cacheDir: path.join(project, "cache"),
      optimizeDeps: { include: [], noDiscovery: true }, plugins: [] }
    const resolved = await resolveConfig(mergeConfig(base, config.composeVite(undefined, target)(base)), "serve")
    const metadata = await optimizeDeps(resolved, true)
    for (const { owner, id } of needed) assert.ok(metadata.optimized[`${owner} > ${id}`], `${owner} > ${id} exposes CommonJS to the browser without prebundling`)
    // Optimized modules/chunks must be a closed ESM graph rather than retain
    // unprocessed bare imports into node_modules.
    for (const entry of [...Object.values(metadata.optimized), ...Object.values(metadata.chunks)]) {
      const sf = ts.createSourceFile(entry.file, fs.readFileSync(entry.file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS)
      for (const node of sf.statements) if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
        const id = node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier) ? node.moduleSpecifier.text : undefined
        if (id) assert.ok(!bare(id), `${entry.file} still imports raw dependency ${id}`)
      }
    }
  })
}
