import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import test from "node:test"
import type { ComponentType, ReactNode } from "react"
import type { ActorPolicy, PermissionsContextValue } from "../src/lib/permissions/types.ts"
import { record, callable, defined } from "./helpers.mts"
import { createElement } from "react"
import { renderToString } from "react-dom/server"
import { build, stop } from "esbuild"
import { scanTree } from "../scripts/license-scope.mts"
import { tmpDir, write } from "./helpers.mts"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const result = await build({
  stdin: { contents: 'export { PermissionsProvider, usePermissions } from "./src/providers/permissions-provider"', resolveDir: root, loader: "ts" },
  bundle: true, write: false, jsx: "automatic", format: "esm", platform: "node", packages: "external",
  plugins: [{ name: "native-react-identity", setup(builder) {
    builder.onResolve({ filter: /^react(?:\/jsx-runtime)?$/ }, args => ({ path: import.meta.resolve(args.path), external: true }))
  } }],
})
stop()
const loaded: unknown = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`)
type Access = Pick<PermissionsContextValue, "hasPermission" | "hasAllPermissions" | "can">
interface PermissionProps { policy: ActorPolicy | null; isRbacEnabled: boolean; children?: ReactNode }
const provider = record(loaded).PermissionsProvider
const hook = record(loaded).usePermissions
callable(provider)
callable(hook)
const PermissionsProvider = provider as ComponentType<PermissionProps>
const usePermissions = hook as () => Access
function readAccess(props: PermissionProps) {
  let access: Access | undefined
  function Probe() { access = usePermissions(); return null }
  renderToString(createElement(PermissionsProvider, props, createElement(Probe)))
  return defined(access)
}
test("native permission provider refuses ungranted permissions when RBAC is enabled", () => {
  const denied = readAccess({ policy: null, isRbacEnabled: true })
  assert.equal(denied.hasPermission("order:read"), false)
  assert.equal(denied.can("customer", "create"), false)
  const limited = readAccess({ policy: { permissions: ["order:read"], roles: [], covered_roles: [] }, isRbacEnabled: true })
  assert.equal(limited.hasPermission("order:read"), true)
  assert.equal(limited.hasPermission("order:update"), false)
  assert.equal(limited.hasAllPermissions(["order:read", "order:update"]), false)
})
test("native no-RBAC behavior is retained only when the module gate disables RBAC", () => {
  const access = readAccess({ policy: null, isRbacEnabled: false })
  assert.equal(access.hasPermission("order:read"), true)
  assert.equal(access.can("customer", "create"), true)
})
test("the native public permission hook requires its real provider", () => {
  function Probe() { usePermissions(); return null }
  assert.throws(() => renderToString(createElement(Probe)), /within a PermissionsProvider/)
  const exported = fs.readFileSync(path.join(root, "src/exports/hooks.ts"), "utf8")
  assert.match(exported, /usePermissions,[\s\S]*from "\.\.\/providers\/permissions-provider"/)
  assert.ok(!exported.includes("useCommunityPluginAccess"))
})
test("2.23.1 scanner permits MIT Admin permission integrations and rejects restricted backend imports", t => {
  const folder = tmpDir(t)
  write(folder, "src/hooks/use-resource-permissions.tsx", 'export { usePermissions } from "../providers/permissions-provider"\n')
  assert.deepEqual(scanTree(folder, { srcRoot: path.join(folder, "src") }), [])
  write(folder, "src/lib/restricted.ts", 'export { default } from "@medusajs/rbac"\n')
  assert.ok(scanTree(folder, { srcRoot: path.join(folder, "src") }).some(f => f.kind === "enterprise-import"))
})
