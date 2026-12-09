import assert from "node:assert/strict"
import fs from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { test } from "node:test"
import { build, mergeConfig, resolveConfig } from "vite"
import type { InlineConfig } from "vite"
import config from "../config/index.mts"
import { tmpDir, write } from "./helpers.mts"

const require = createRequire(import.meta.url)
const bundlerRequire = createRequire(require.resolve("@medusajs/admin-bundler"))
const nativeCss = bundlerRequire.resolve("@medusajs/dashboard/css")

for (const provider of ["medusa", "framework"] as const) {
  for (const mode of ["dist", "source"] as const) {
    test(`${mode} selection resolves the consumer ${provider} bundler in a strict PNPM graph without a top-level bundler`, async t => {
      const fixture = tmpDir(t)
      const app = path.join(fixture, "app"), root = path.join(app, ".medusa/client")
      write(app, "package.json", JSON.stringify({ name: "strict-consumer", private: true }))
      const providerRoot = path.join(fixture, "store", provider, "node_modules/@medusajs", provider)
      const bundlerRoot = path.join(fixture, "store/bundler/node_modules/@medusajs/admin-bundler")
      const vendorRoot = path.join(fixture, "store/vendor/node_modules/@medusajs/dashboard")
      write(providerRoot, "package.json", JSON.stringify({ name: `@medusajs/${provider}`, version: "2.23.1", main: "index.js" }))
      write(providerRoot, "index.js", "module.exports = {}\n")
      write(bundlerRoot, "package.json", JSON.stringify({ name: "@medusajs/admin-bundler", version: "2.23.1", main: "index.js" }))
      write(bundlerRoot, "index.js", "module.exports = {}\n")
      write(vendorRoot, "package.json", JSON.stringify({ name: "@medusajs/dashboard", version: "2.23.1", exports: { "./css": "./dist/app.css" } }))
      const consumerCss = write(vendorRoot, "dist/app.css", `.consumer-${provider}-style-witness { display: grid }\n`)
      const link = (target: string, destination: string) => { fs.mkdirSync(path.dirname(destination), { recursive: true }); fs.symlinkSync(target, destination, "dir") }
      link(providerRoot, path.join(app, "node_modules/@medusajs", provider))
      link(bundlerRoot, path.join(path.dirname(providerRoot), "admin-bundler"))
      link(vendorRoot, path.join(path.dirname(bundlerRoot), "dashboard"))
      // Dependencies used by the source CSS adapter live beside this bundler,
      // rather than being hoisted into the application or Dashboard package.
      const tailwindRoot = path.join(fixture, "store/bundler/node_modules/tailwindcss")
      write(tailwindRoot, "package.json", JSON.stringify({ name: "tailwindcss", exports: { "./index.css": "./index.css" } }))
      const consumerTailwind = write(tailwindRoot, "index.css", "/* consumer Tailwind witness */\n")
      const presetRoot = path.join(fixture, "store/bundler/node_modules/@medusajs/ui-preset")
      write(presetRoot, "package.json", JSON.stringify({ name: "@medusajs/ui-preset", exports: { "./theme.css": "./theme.css" } }))
      const consumerTheme = write(presetRoot, "theme.css", "/* consumer theme witness */\n")
      const generatedImport = path.relative(root, consumerCss).split(path.sep).join("/")
      write(root, "index.css", `@import ${JSON.stringify(generatedImport)};\n`)
      assert.throws(() => createRequire(path.join(app, "package.json")).resolve("@medusajs/admin-bundler"), (error: unknown) => error instanceof Error && "code" in error && error.code === "MODULE_NOT_FOUND")
      t.mock.method(process, "cwd", () => app)
      const target = { mode, dir: path.join(fixture, "selected-dashboard") }
      for (const files of Object.values(config.ENTRIES)) write(target.dir, files[mode === "dist" ? "dist" : "source"], "export default 1\n")
      const base: InlineConfig = { root, configFile: false, logLevel: "silent", plugins: [] }
      const selected = config.composeVite(undefined, target)(base)
      const resolved = await resolveConfig(mergeConfig(base, selected), "build")
      const selectedCss = path.join(target.dir, config.ENTRIES["/css"][mode === "dist" ? "dist" : "source"])
      assert.equal(await resolved.createResolver()(consumerCss, path.join(root, "entry.js")), selectedCss, "Use this consumer's bundler CSS, not a hoisted or package-peer copy")
      assert.equal(await resolved.createResolver()(generatedImport, path.join(root, "index.css")), selectedCss)
      if (mode === "source") {
        const plugin = config.b2bDashboardVitePlugin(target, config.createDashboardAliases(target))
        const transformed = await plugin.transform('@import "tailwindcss";\n@import "@medusajs/ui-preset/theme.css";', selectedCss)
        assert(transformed)
        assert(transformed.code.includes(consumerTailwind))
        assert(transformed.code.includes(consumerTheme))
      }
    })
  }
}

for (const mode of ["dist", "source"] as const) {
  test(`${mode} selection retains unrelated merchant plugin CSS aliases`, async t => {
    const root = tmpDir(t)
    const target = { mode, dir: path.join(root, "selected-dashboard") }
    for (const files of Object.values(config.ENTRIES)) write(target.dir, files[mode === "dist" ? "dist" : "source"], "export default 1\n")
    const otherCss = path.join(root, "other.css")
    write(root, "other.css", ".merchant-style-witness { display: block }\n")
    const base: InlineConfig = { root, configFile: false, logLevel: "silent", plugins: [] }
    const selected = config.composeVite(() => ({
      plugins: [{ name: "other-plugin-unrelated-css", config: () => ({ resolve: { alias: [{ find: "merchant/theme.css", replacement: otherCss }] } }) }],
    }), target)(base)
    const resolved = await resolveConfig(mergeConfig(base, selected), "build")
    assert.equal(await resolved.createResolver()("merchant/theme.css", path.join(root, "entry.js")), otherCss)
    assert.equal(await resolved.createResolver()(nativeCss, path.join(root, "entry.js")), path.join(target.dir, config.ENTRIES["/css"][mode === "dist" ? "dist" : "source"]))
  })
  for (const importKind of ["resolved", "generated-relative"] as const) {
    test(`${mode} selection rejects a merchant plugin taking over the ${importKind} stylesheet import`, async t => {
      const root = tmpDir(t)
      const target = { mode, dir: path.join(root, "selected-dashboard") }
      for (const files of Object.values(config.ENTRIES)) write(target.dir, files[mode === "dist" ? "dist" : "source"], "export default 1\n")
      const importId = importKind === "resolved" ? nativeCss : path.relative(root, nativeCss).split(path.sep).join("/")
      const base: InlineConfig = { root, configFile: false, logLevel: "silent", plugins: [] }
      const selected = config.composeVite(() => ({
        plugins: [{ name: "other-plugin-css-selection", config: () => ({ resolve: { alias: [{ find: importId, replacement: path.join(root, "other.css") }] } }) }],
      }), target)(base)
      // The application entry remains correctly aliased. The final CSS guard
      // must independently reject the plugin's later Vite config contribution.
      await assert.rejects(resolveConfig(mergeConfig(base, selected), "build"), /stylesheet .* does not resolve to the selected dashboard/)
    })
  }
  test(`${mode} selection includes the selected stylesheet through native admin-bundler relative CSS imports without Core`, async t => {
    const root = tmpDir(t)
    const target = { mode, dir: path.join(root, "selected-dashboard") }
    for (const files of Object.values(config.ENTRIES)) {
      write(target.dir, files[mode === "dist" ? "dist" : "source"], "export default 1\n")
    }
    const selectedCss = path.join(target.dir, config.ENTRIES["/css"][mode === "dist" ? "dist" : "source"])
    write(root, path.relative(root, selectedCss), ".manta-dashboard-style-witness { display: grid; color: rgb(17, 29, 41) }\n")
    write(root, "index.html", '<!doctype html><script type="module" src="./entry.js"></script>')
    write(root, "entry.js", 'import "./index.css"; document.body.className = "manta-dashboard-style-witness";')
    // Medusa2.23.1 writeCSSFile resolves the native asset before Vite sees it;
    // the symbolic @medusajs/dashboard/css alias alone cannot select this import.
    const generatedImport = path.relative(root, nativeCss).split(path.sep).join("/")
    write(root, "index.css", `@import ${JSON.stringify(generatedImport)};\n`)
    const base: InlineConfig = { root, configFile: false, logLevel: "silent", plugins: [], build: { write: false } }
    const selected = mergeConfig(base, config.composeVite(undefined, target)(base))
    const resolved = await resolveConfig(selected, "build")
    assert.equal(await resolved.createResolver()(nativeCss, path.join(root, "entry.js")), selectedCss)
    const emitted = await build(selected)
    const outputs = Array.isArray(emitted) ? emitted : [emitted]
    const css = outputs.flatMap(output => "output" in output ? output.output : []).flatMap(asset => asset.type === "asset" && asset.fileName.endsWith(".css") ? [typeof asset.source === "string" ? asset.source : Buffer.from(asset.source).toString("utf8")] : []).join("\n")
    assert.match(css, /\.manta-dashboard-style-witness/)
    assert.match(css, /display:\s*grid/)
    assert.doesNotMatch(css, /Inter-Regular/, "Native CSS must not replace the explicitly selected stylesheet")
  })
}
