import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { createRequire } from "node:module"
import { fileURLToPath } from "node:url"
import test from "node:test"
import { createElement } from "react"
import { renderToString } from "react-dom/server"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { build, stop } from "esbuild"
import { ENTERPRISE_SYMBOLS, scanTree } from "../scripts/license-scope.mjs"
import { tmpDir, write } from "./helpers.mjs"

const require = createRequire(import.meta.url)
const ts = require("typescript")
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const backend = {}
globalThis.__communityPluginAccessTest = backend
const result = await build({
  stdin: { contents: 'export * from "./src/hooks/use-community-plugin-access"; export { modulesQueryOptions } from "./src/hooks/api/modules"; export { usersQueryKeys } from "./src/hooks/api/users";', resolveDir: root, loader: "ts" },
  bundle: true, write: false, format: "esm", platform: "node", packages: "external",
  plugins: [{ name: "community-plugin-sdk-boundary", setup(builder) {
    builder.onResolve({ filter: /^(react|@tanstack\/react-query)$/ }, args => ({ path: import.meta.resolve(args.path), external: true }))
    builder.onResolve({ filter: /\/lib\/(client|query-client)$/ }, args => ({ path: args.path.endsWith("/query-client") ? "query-client" : "sdk", namespace: "stub" }))
    builder.onLoad({ filter: /.*/, namespace: "stub" }, args => ({ contents: args.path === "sdk" ? "export const sdk = {admin: {module: {list: () => globalThis.__communityPluginAccessTest.list()}, user: {me: () => globalThis.__communityPluginAccessTest.me()}}}" : "export const queryClient = new Proxy({}, {get: (_, key) => {const client = globalThis.__communityPluginAccessTest.client; return typeof client[key] === 'function' ? client[key].bind(client) : client[key]}})", loader: "js" }))
  } }],
})
stop()
const { useCommunityPluginAccess, modulesQueryOptions, usersQueryKeys } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`)

function createClient(t) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 90000 } } })
  backend.client = client
  t.after(() => client.clear())
  return client
}
function readAccess(client) {
  let access
  function Probe() { access = useCommunityPluginAccess(); return null }
  renderToString(createElement(QueryClientProvider, { client }, createElement(Probe)))
  return access
}
async function authenticate(client, response = { user: { id: "user_admin" } }) {
  backend.me = async () => response
  return client.fetchQuery({ queryKey: usersQueryKeys.me(), queryFn: () => backend.me(), staleTime: 0 })
}
async function modulesFromServer(client, response) {
  await authenticate(client)
  backend.list = async () => response
  return client.fetchQuery(modulesQueryOptions)
}
function checks(access) {
  return [
    access.hasPermission("cloud_announcement:read"),
    access.hasPermission("cloud_announcement:update"),
    access.hasPermission("order:read"),
    access.can("customer", "create"),
    access.hasAnyPermission(["cloud_announcement:read"]),
    access.hasAllPermissions(["cloud_announcement:read", "cloud_announcement:update"]),
    access.hasRole("super_admin"),
    access.hasRole("store_admin", "assigned"),
    access.hasAnyRole(["store_admin"], "covers"),
    access.hasAllRoles(["store_admin"], "assigned"),
  ]
}

test("the actual Cloud plugin's complete Dashboard ABI is exported", () => {
  const cloud = path.join(path.dirname(require.resolve("@medusajs/cloud/package.json")), ".medusa/server/src/admin/index.mjs")
  const parse = file => ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS)
  const imports = parse(cloud).statements.filter(ts.isImportDeclaration).filter(node => node.moduleSpecifier.text.startsWith("@medusajs/dashboard"))
  assert.ok(imports.length > 0)
  const source = parse(path.join(root, "src/exports/hooks.ts"))
  const exports = new Set(source.statements.filter(ts.isExportDeclaration).flatMap(node => node.exportClause?.elements?.map(element => element.name.text) ?? []))
  for (const node of imports) {
    assert.equal(node.moduleSpecifier.text, "@medusajs/dashboard/hooks")
    for (const binding of node.importClause.namedBindings.elements) assert.ok(exports.has((binding.propertyName ?? binding.name).text))
  }
})

test("a successful native module response without RBAC retains legacy Admin behavior", async t => {
  const client = createClient(t)
  await modulesFromServer(client, { modules: [{ key: "user" }, { key: "order" }] })
  const access = readAccess(client)
  assert.deepEqual(checks(access), Array(10).fill(true))
  assert.equal(access.policy, null)
  assert.deepEqual(access.roles, [])
  assert.equal(access.isLoading, false)
})

test("installed RBAC fails closed for every permission and assigned or covered role", async t => {
  const client = createClient(t)
  await modulesFromServer(client, { modules: [{ key: "user" }, { key: "rbac" }] })
  const access = readAccess(client)
  assert.deepEqual(checks(access), Array(10).fill(false))
  assert.equal(access.policy, null)
  assert.deepEqual(access.roles, [])
})

test("unknown and malformed module lists fail closed", async t => {
  const pending = createClient(t)
  const loading = readAccess(pending)
  assert.equal(loading.isLoading, true)
  assert.deepEqual(checks(loading), Array(10).fill(false))
  for (const response of [null, {}, { modules: null }, { modules: [{}] }, { modules: [{ key: 1 }] }, { modules: [{ key: "" }] }, { modules: [{ key: " " }] }]) {
    const client = createClient(t)
    await modulesFromServer(client, response)
    assert.deepEqual(checks(readAccess(client)), Array(10).fill(false))
  }
})

test("a pending module refetch fails closed while an earlier Community response is cached", async t => {
  const client = createClient(t)
  await modulesFromServer(client, { modules: [{ key: "user" }] })
  let release
  backend.list = () => new Promise(resolve => { release = resolve })
  const refetch = client.fetchQuery({ ...modulesQueryOptions, staleTime: 0 })
  const access = readAccess(client)
  assert.equal(access.isLoading, true)
  assert.deepEqual(checks(access), Array(10).fill(false))
  release({ modules: [{ key: "rbac" }] })
  await refetch
  assert.deepEqual(checks(readAccess(client)), Array(10).fill(false))
})

test("a backend refusal fails closed even when a prior Community module list is cached", async t => {
  const client = createClient(t)
  await modulesFromServer(client, { modules: [{ key: "user" }] })
  backend.list = async () => { throw Object.assign(new Error("Forbidden"), { status: 403 }) }
  await assert.rejects(client.fetchQuery({ ...modulesQueryOptions, staleTime: 0 }), /Forbidden/)
  assert.deepEqual(checks(readAccess(client)), Array(10).fill(false))
})

test("cached module data never grants access to a missing, malformed or refused actor", async t => {
  for (const response of [{ user: null }, {}, { user: {} }, { user: { id: 1 } }, { user: { id: "" } }]) {
    const client = createClient(t)
    await modulesFromServer(client, { modules: [{ key: "user" }] })
    await authenticate(client, response)
    assert.deepEqual(checks(readAccess(client)), Array(10).fill(false))
  }
  const client = createClient(t)
  await modulesFromServer(client, { modules: [{ key: "user" }] })
  backend.me = async () => { throw Object.assign(new Error("Unauthenticated"), { status: 401 }) }
  await assert.rejects(client.fetchQuery({ queryKey: usersQueryKeys.me(), queryFn: () => backend.me(), staleTime: 0 }), /Unauthenticated/)
  assert.deepEqual(checks(readAccess(client)), Array(10).fill(false))
})

test("an actor refetch or removed authentication cache fails closed despite cached Community modules", async t => {
  const client = createClient(t)
  await modulesFromServer(client, { modules: [{ key: "user" }] })
  let release
  backend.me = () => new Promise(resolve => { release = resolve })
  const refetch = client.fetchQuery({ queryKey: usersQueryKeys.me(), queryFn: () => backend.me(), staleTime: 0 })
  const pending = readAccess(client)
  assert.equal(pending.isLoading, true)
  assert.deepEqual(checks(pending), Array(10).fill(false))
  release({ user: { id: "user_new" } })
  await refetch
  assert.deepEqual(checks(readAccess(client)), Array(10).fill(true))
  client.removeQueries({ queryKey: usersQueryKeys.me() })
  assert.deepEqual(checks(readAccess(client)), Array(10).fill(false))
})

const aliases = [
  ["src/exports/hooks.ts", 'export { useCommunityPluginAccess as usePermissions } from "../hooks/use-community-plugin-access"'],
  ["dist/types/exports/hooks.d.ts", 'export { useCommunityPluginAccess as usePermissions } from "../hooks/use-community-plugin-access";'],
  ["dist/hooks.mjs", "  useCommunityPluginAccess as usePermissions,"],
  ["dist/hooks.js", "  usePermissions: () => useCommunityPluginAccess,"],
]

test("the license scanner permits only the four exact original ABI alias forms", t => {
  const dir = tmpDir(t)
  for (const [file, alias] of aliases) write(dir, file, alias + "\n")
  assert.deepEqual(scanTree(dir), [])
  write(dir, "src/copied.ts", aliases[0][1])
  assert.ok(scanTree(dir).some(finding => finding.file === "src/copied.ts" && finding.detail === "usePermissions"))
})

test("the license scanner rejects same-line declarations, imports, calls and other Enterprise symbols", t => {
  for (const [file, alias] of aliases) {
    for (const injection of [
      `${alias}; const usePermissions = () => true`,
      `${alias}; usePermissions()`,
      `import { usePermissions } from "./copied"; ${alias}`,
      `${alias}; const PermissionGuard = () => null`,
      alias.replace("useCommunityPluginAccess", "copiedHook"),
    ]) {
      const dir = tmpDir(t)
      write(dir, file, injection + "\n")
      assert.ok(scanTree(dir).some(finding => finding.kind === "enterprise-symbol"), `${file}: ${injection}`)
    }
  }
})


test("every banned Enterprise symbol remains rejected outside the exact ABI alias", t => {
  assert.ok(ENTERPRISE_SYMBOLS.includes("usePermissions"))
  const dir = tmpDir(t)
  for (const symbol of ENTERPRISE_SYMBOLS) {
    write(dir, "dist/hooks.mjs", `const ${symbol} = null;\n`)
    assert.ok(scanTree(dir).some(finding => finding.kind === "enterprise-symbol" && finding.detail === symbol), symbol)
  }
})
