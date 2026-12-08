// Builds dist/ from src/ with the same public layout as @medusajs/dashboard:
// app, components, hooks and lib entries in ESM (.mjs, split chunks) and CJS
// (.js), a precompiled app.css with its fonts, and declaration files.
//
// Usage: node scripts/build.mjs [--no-types | --types-only]

import { execFileSync } from "node:child_process"
import fs from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath } from "node:url"

const require = createRequire(import.meta.url)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const dist = path.join(root, "dist")
const withTypes = !process.argv.includes("--no-types")
const typesOnly = process.argv.includes("--types-only")
if (typesOnly && !withTypes) throw new Error("--types-only cannot be combined with --no-types")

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
  execFileSync(process.execPath, [path.join(root, "scripts/build-assets.mjs")], {
    stdio: "inherit",
  })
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
