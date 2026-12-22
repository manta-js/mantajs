// Builds dist/ from src/ with the same public layout as @medusajs/dashboard:
// app, components, hooks and lib entries in ESM (.mjs, split chunks) and CJS
// (.js), a precompiled app.css with its fonts, and declaration files.
//
// Usage: node scripts/build.mjs [--no-types | --types-only]

import { localizeDraft } from "./localize-draft.mts"
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath } from "node:url"

const require = createRequire(import.meta.url)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const withTypes = !process.argv.includes("--no-types")
const typesOnly = process.argv.includes("--types-only")
if (typesOnly && !withTypes) throw new Error("--types-only cannot be combined with --no-types")

// Source checkout bootstrap: generated tools never need to be committed.
// Config is built first because emitted inventory uses its npm-compatible ESM file.
execFileSync(process.execPath, [path.join(root, "config/build.mts")], { stdio: "inherit" })
const toolsOutput = path.join(root, ".tools-build")
fs.rmSync(toolsOutput, { recursive: true, force: true })
execFileSync(process.execPath, [require.resolve("typescript/bin/tsc"), "-p", path.join(root, "tsconfig.tools.emit.json")], { stdio: "inherit" })
for (const file of fs.readdirSync(path.join(toolsOutput, "scripts"))) {
  if (!file.endsWith(".mjs")) continue
  const target = path.join(root, "scripts", file)
  fs.copyFileSync(path.join(toolsOutput, "scripts", file), target)
  if (file === "cli.mjs") fs.chmodSync(target, 0o755)
}
fs.rmSync(toolsOutput, { recursive: true, force: true })

const dist = path.join(root, "dist")

// Keep this coordinator light: the asset process must exit before tsc starts.
// That releases both PostCSS's source graph and the esbuild service under the
// same memory limit used for the declaration phase.
if (typesOnly) {
  // Explicit declaration-only regeneration preserves the previously built UI.
  // The release caller must separately prove that runtime inputs are unchanged.
  for (const asset of ["app.js", "app.mjs", "app.css"]) {
    if (!fs.statSync(path.join(dist, asset)).isFile()) throw new Error(`missing built asset: ${asset}`)
  }
} else {
  fs.rmSync(dist, { recursive: true, force: true })
  const nativeDraft = path.join(path.dirname(require.resolve("@medusajs/draft-order/package.json")), ".medusa/server/src/admin/index.mjs")
  execFileSync(process.execPath, [path.join(root, "scripts/adapt-draft-order.mjs"), nativeDraft, root], { stdio: "inherit" })
  execFileSync(process.execPath, [path.join(root, "scripts/build-assets.mjs")], {
    stdio: "inherit",
  })
  // Keep the upstream adapter byte-identical for provenance and Core generation.
  const source = fs.readFileSync(path.join(root, "src/extensions/draft-order/admin.mjs"), "utf8")
  fs.writeFileSync(path.join(dist, "draft-i18n.mjs"), localizeDraft(source))
}

if (withTypes) {
  fs.rmSync(path.join(dist, "types"), { recursive: true, force: true })
  const tsc = require.resolve("typescript/bin/tsc")
  // A diagnostic fails the build: declarations are only published when the
  // sources typecheck.
  execFileSync(process.execPath, [tsc, "-p", path.join(root, "tsconfig.build.json")], {
    stdio: "inherit",
  })
  // tsc mirrors src/ into dist/types/ without copying CSS. The declaration's
  // side-effect import must point to the CSS asset actually distributed in dist/.
  const appDeclaration = path.join(dist, "types/app.d.ts")
  const declaration = fs.readFileSync(appDeclaration, "utf8")
  const cssImport = /^import\s+(["'])\.\/app\.css\1;?[ \t]*$/m
  if (!cssImport.test(declaration)) throw new Error("missing expected app CSS declaration import")
  if (!fs.existsSync(path.join(dist, "app.css"))) throw new Error("missing distributed app.css")
  fs.writeFileSync(appDeclaration, declaration.replace(cssImport, 'import "../app.css";'))
  const shims = {
    "index.d.ts": 'export * from "./types/index"\nexport { default } from "./types/index"\n',
    "components.d.ts": 'export * from "./types/exports/components"\n',
    "hooks.d.ts": 'export * from "./types/exports/hooks"\n',
    "lib.d.ts": 'export * from "./types/exports/lib"\n',
  }
  for (const [file, body] of Object.entries(shims)) {
    fs.writeFileSync(path.join(dist, file), body)
  }
  for (const target of Object.keys(shims)) {
    const emitted = path.join(dist, "types", target === "index.d.ts" ? "index.d.ts" : `exports/${target}`)
    if (!fs.existsSync(emitted)) throw new Error(`missing declarations: ${emitted}`)
  }
}

const files = fs.readdirSync(dist)
console.log(
  JSON.stringify({
    mjs: files.filter((f) => f.endsWith(".mjs")).length,
    js: files.filter((f) => f.endsWith(".js")).length,
    css_bytes: fs.statSync(path.join(dist, "app.css")).size,
    types: withTypes,
  })
)
