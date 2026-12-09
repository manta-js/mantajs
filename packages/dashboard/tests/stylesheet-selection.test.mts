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
