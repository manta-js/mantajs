import assert from "node:assert/strict"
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
