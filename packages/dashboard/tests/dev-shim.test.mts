import assert from "node:assert/strict"
import fs from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { test } from "node:test"
import { mergeConfig, optimizeDeps, resolveConfig } from "vite"
import type { InlineConfig } from "vite"
import { record, defined } from "./helpers.mts"
import config from "../config/index.mts"
import { tmpDir, write } from "./helpers.mts"

const require = createRequire(import.meta.url)
const nativeRoot = path.dirname(require.resolve("@medusajs/draft-order/package.json"))
const nativeRequire = createRequire(path.join(nativeRoot, "package.json"))

// The adapted native Draft entry is excluded from discovery. Its external
// CommonJS dependencies must still have browser ESM facades, even before Vite
// has crawled a Draft route. Use the actual installed packages and optimizer.
for (const mode of ["source", "dist"] as const) {
  test(`${mode} selection prepares browser interop for the excluded Draft dependencies`, async t => {
    const root = tmpDir(t)
    write(root, "package.json", JSON.stringify({ type: "module" }))
    const modules = path.join(root, "node_modules")
    fs.mkdirSync(path.join(modules, "@medusajs"), { recursive: true })
    fs.symlinkSync(nativeRoot, path.join(modules, "@medusajs/draft-order"), "dir")
    // React is the shim's real peer. No counterfeit CommonJS fixtures.
    const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
    fs.mkdirSync(path.join(modules, "@mantajs"), { recursive: true })
    fs.symlinkSync(packageRoot, path.join(modules, "@mantajs/dashboard"), "dir")
    for (const name of config.DEDUPE) {
      const target = path.join(modules, name)
      fs.mkdirSync(path.dirname(target), { recursive: true })
      fs.symlinkSync(fs.realpathSync(path.join(packageRoot, "../../node_modules", name)), target, "dir")
    }
    const target = { mode, dir: path.join(root, "dashboard") }
    for (const files of Object.values(config.ENTRIES)) {
      write(target.dir, files[mode === "dist" ? "dist" : "source"], "export default 1\n")
    }
    const base: InlineConfig = { root, configFile: false, logLevel: "silent", cacheDir: path.join(root, "cache"),
      optimizeDeps: { include: [], noDiscovery: true }, plugins: [] }
    const selected = mergeConfig(base, config.composeVite(undefined, target)(base))
    const resolved = await resolveConfig(selected, "serve")
    const metadata = await optimizeDeps(resolved, true)
    for (const [id, member] of [["use-sync-external-store/shim", "useSyncExternalStore"], ["lodash.debounce", null]] as const) {
      const actual = fs.realpathSync(nativeRequire.resolve(id))
      const prepared = Object.values(metadata.optimized).find(entry => fs.realpathSync(defined(entry.src)) === actual)
      assert.ok(prepared, `${id} must have a browser ESM facade before the excluded Draft route loads`)
      assert.equal(prepared.needsInterop, true, `${id} must retain Vite named/default import interop`)
      const facade: unknown = await import(pathToFileURL(prepared.file).href)
      assert.equal(typeof (member ? record(record(facade).default)[member] : record(facade).default), "function")
    }
  })
}
