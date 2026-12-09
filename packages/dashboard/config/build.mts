import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { createRequire } from "node:module"
import { fileURLToPath } from "node:url"
import { build, stop } from "esbuild"
import ts from "typescript"
const require = createRequire(import.meta.url)
const directory = path.dirname(fileURLToPath(import.meta.url))
const root = path.dirname(directory)
execFileSync(process.execPath,[require.resolve("typescript/bin/tsc"),"-p",path.join(root,"tsconfig.config.json"),"--noEmit"],{stdio:"inherit"})
execFileSync(process.execPath,[require.resolve("typescript/bin/tsc"),"-p",path.join(root,"tsconfig.config.emit.json")],{stdio:"inherit"})
for (const format of ["cjs","esm"] as const) await build({entryPoints:[path.join(directory,"index.mts")],outfile:path.join(directory,format==="cjs"?"index.js":"index.mjs"),bundle:true,packages:"external",platform:"node",format,target:"node22",logLevel:"error"})
stop()
fs.copyFileSync(path.join(root,".config-build/index.d.mts"),path.join(directory,"index.d.ts"))
fs.rmSync(path.join(root,".config-build"),{recursive:true,force:true})

const preset = ts.transpileModule(fs.readFileSync(path.join(root,"build/ui-preset.cts"),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}})
fs.writeFileSync(path.join(root,"build/ui-preset.cjs"),preset.outputText)
