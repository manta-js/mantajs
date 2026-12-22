import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { createRequire } from "node:module"
import { fileURLToPath } from "node:url"
import { json, record, array, string } from "./helpers.mts"
import test from "node:test"
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const require = createRequire(import.meta.url)
const native = path.dirname(require.resolve("@medusajs/dashboard/package.json"))
const hash = (file: string) => createHash("sha256").update(fs.readFileSync(file)).digest("hex")
const rawManifest = record(json(fs.readFileSync(path.join(root, "upstream/dashboard.json"), "utf8")))
const manifest = { upstream: record(rawManifest.upstream), excluded_paths: rawManifest.excluded_paths, copied: array(rawManifest.copied).map(value => { const entry = record(value); return { path: string(entry.path), sha256: string(entry.sha256) } }), manta_delta: array(rawManifest.manta_delta).map(value => { const entry = record(value); return { path: string(entry.path), manta_sha256: string(entry.manta_sha256) } }) }
test("Dashboard is rebased on all 2106 official 2.25.1 source files with an explicit Manta delta", () => {
  assert.equal(manifest.upstream.version, "2.25.1")
  assert.equal(manifest.copied.length, 2106)
  const delta = new Set(manifest.manta_delta.map(entry => entry.path))
  for (const entry of manifest.copied) {
    assert.equal(hash(path.join(native, "src", entry.path)), entry.sha256, `official source ${entry.path}`)
    if (!delta.has(entry.path)) assert.equal(hash(path.join(root, "src", entry.path)), entry.sha256, `unchanged native source ${entry.path}`)
  }
  for (const entry of manifest.manta_delta) assert.equal(hash(path.join(root, "src", entry.path)), entry.manta_sha256, `declared Manta delta ${entry.path}`)
  assert.deepEqual(manifest.excluded_paths, [])
})
test("native authentication, RBAC, SSO, audit and route guards retain their upstream implementation", () => {
  for (const file of ["components/authentication/protected-route/protected-route.tsx", "components/authentication/route-permission-guard/route-permission-guard.tsx", "providers/permissions-provider/permissions-provider.tsx", "providers/permissions-provider/use-permissions.tsx", "dashboard-app/routes/wrap-route-loaders.ts", "routes/login/login.tsx", "routes/login/components/sso-login.tsx", "routes/audit-logs/common/audit-module-loader.ts"]) assert.equal(hash(path.join(root, "src", file)), hash(path.join(native, "src", file)), file)
  assert.ok(!fs.existsSync(path.join(root, "src/hooks/use-community-plugin-access.ts")))
})
test("table and CSS toolchains match the upstream release rather than only its version label", () => {
  const pkg = record(json(fs.readFileSync(path.join(root, "package.json"), "utf8")))
  const upstream = record(json(fs.readFileSync(path.join(native, "package.json"), "utf8")))
  const suite = record(json(fs.readFileSync(path.join(root, "../../package.json"), "utf8")))
  assert.equal(pkg.version, suite.version)
  for (const dep of ["@tanstack/react-table", "radix-ui", "@radix-ui/react-dialog", "@radix-ui/react-dismissable-layer", "react-hook-form", "zod"]) assert.equal(record(pkg.dependencies)[dep], record(upstream.dependencies)[dep], dep)
  assert.match(fs.readFileSync(path.join(root, "src/index.css"), "utf8"), /@import "@medusajs\/ui-preset\/theme.css"/)
  assert.equal(record(pkg.devDependencies)["@medusajs/ui-preset"], "2.25.1")
})
