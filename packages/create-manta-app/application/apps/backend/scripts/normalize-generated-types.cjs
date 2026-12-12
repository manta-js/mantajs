// Medusa 2.23.1 emits three known query settings properties twice.
// Normalize only their exact identical adjacent pairs; other declarations stay intact.
const fs = require("node:fs")
const path = require("node:path")
const crypto = require("node:crypto")
const { normalizeQueryDeclarations } = require("./normalize-query-declarations.cjs")
let directory = path.dirname(require.resolve("@medusajs/medusa"))
let version
while (true) {
  const manifest = path.join(directory, "package.json")
  if (fs.existsSync(manifest)) {
    const value = JSON.parse(fs.readFileSync(manifest, "utf8"))
    if (value.name === "@medusajs/medusa") { version = value.version; break }
  }
  const parent = path.dirname(directory)
  if (parent === directory) throw new Error("Medusa manifest not found")
  directory = parent
}
if (version !== "2.23.1") throw new Error("Review generated-type compatibility for Medusa " + version)
const nativeTypes = path.resolve(__dirname, "../vendor/medusa-cloud-types")
const provenance = JSON.parse(fs.readFileSync(path.join(nativeTypes, "PROVENANCE.json"), "utf8"))
const cloudRoot = path.dirname(require.resolve("@medusajs/cloud/package.json"))
const cloudPackage = JSON.parse(fs.readFileSync(path.join(cloudRoot, "package.json"), "utf8"))
if (cloudPackage.version !== "2.23.1" || provenance.version !== "2.23.1") throw new Error("Review native Cloud declaration version")
const fingerprint = value => crypto.createHash("sha256").update(value).digest("hex")
for (const item of provenance.runtime) {
  if (fingerprint(fs.readFileSync(path.join(cloudRoot, item.installed))) !== item.installed_sha256) throw new Error("Native Cloud runtime differs from typed source: " + item.installed)
}
for (const [file, hash] of Object.entries(provenance.declarations)) {
  if (fingerprint(fs.readFileSync(path.join(nativeTypes, file))) !== hash) throw new Error("Native Cloud declaration artifact changed: " + file)
}
const bindingsFile = path.resolve(__dirname, "../.medusa/types/modules-bindings.d.ts")
const originalBindings = fs.readFileSync(bindingsFile, "utf8")
const nativeImport = "import type Cloud from '@medusajs/cloud/.medusa/server/src/modules/cloud'"
const typedImport = "import type Cloud from '../../vendor/medusa-cloud-types/modules/cloud'"
const typedBindings = originalBindings.replace(nativeImport, typedImport)
if (typedBindings.includes(nativeImport)) throw new Error("Unexpected multiple native Cloud type imports")
if (typedBindings !== originalBindings) fs.writeFileSync(bindingsFile, typedBindings)
console.log(JSON.stringify({ native_cloud_runtime_unchanged: true, binding_before_sha256: fingerprint(originalBindings), binding_after_sha256: fingerprint(typedBindings), native_declaration_files: Object.keys(provenance.declarations).length }))
const file = path.resolve(__dirname, "../.medusa/types/query-entry-points.d.ts")
const before = fs.readFileSync(file, "utf8")
const normalized = normalizeQueryDeclarations(before, version)
const after = normalized.text
if (after !== before) fs.writeFileSync(file, after)
const sha256 = value => crypto.createHash("sha256").update(value).digest("hex")
console.log(JSON.stringify({ medusa: version, generated_file: ".medusa/types/query-entry-points.d.ts", normalized_identical_pair: after !== before, normalized_properties: normalized.properties, before_sha256: sha256(before), after_sha256: sha256(after) }))
