// Asset phase runs separately so its CSS AST and esbuild service are released
// before declaration generation begins.
import fs from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath } from "node:url"
import * as esbuild from "esbuild"
import { assetBuildOptions } from "./build-options.mts"

const require = createRequire(import.meta.url)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const src = path.join(root, "src")
const dist = path.join(root, "dist")

const entryPoints = {
  app: "src/app.tsx",
  components: "src/exports/components.tsx",
  hooks: "src/exports/hooks.ts",
  lib: "src/exports/lib.ts",
}

// The upstream bundles do not import their CSS: consumers load it through
// "@medusajs/dashboard/css". Stylesheet imports are dropped here as well.
const dropCss: esbuild.Plugin = {
  name: "drop-css",
  setup(build) {
    build.onResolve({ filter: /\.css$/ }, (args) => ({
      path: args.path,
      namespace: "drop-css",
    }))
    build.onLoad({ filter: /.*/, namespace: "drop-css" }, () => ({
      contents: "",
      loader: "js",
    }))
  },
}

const shared = assetBuildOptions({
  root,
  entryPoints,
  dist,
  plugins: [dropCss],
})

await esbuild.build({
  ...shared,
  format: "esm",
  splitting: true,
  chunkNames: "chunk-[hash]",
  outExtension: { ".js": ".mjs" },
})
await esbuild.build({ ...shared, format: "cjs" })
// The bundler service is no longer needed while compiling the stylesheet.
esbuild.stop()

// CSS: Tailwind over the fork's own sources, so the stylesheet covers every
// class the fork uses, including the B2B screens.
const postcss: typeof import("postcss").default = require("postcss")
const tailwind: typeof import("@tailwindcss/postcss").default = require("@tailwindcss/postcss")
const uiRoot = path.resolve(path.dirname(require.resolve("@medusajs/ui")), "../..")
const cssIn = fs.readFileSync(path.join(src, "index.css"), "utf8")
  .replace('@source "../../../design-system/ui/src";', `@source "${uiRoot}/dist";\n@source "${src}";`)
const css = await postcss([tailwind({ base: root })]).process(cssIn, {
  from: path.join(src, "index.css"), to: path.join(dist, "app.css"),
})
fs.writeFileSync(path.join(dist, "app.css"), `/* src/index.css */\n${css.css}`)
fs.cpSync(path.join(src, "assets/fonts"), path.join(dist, "assets/fonts"), {
  recursive: true,
})
