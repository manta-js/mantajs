import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import test from "node:test"
import { build, stop } from "esbuild"
import type { DashboardPlugin, ExtensionApi } from "../src/dashboard-app/types.ts"
import { placeCommerceSettings } from "../src/lib/commerce-space/settings-navigation.ts"
import { buildCommerceMenu } from "../src/lib/commerce-space/space.ts"

const root = fileURLToPath(new URL("../", import.meta.url))
// Exercise the real DashboardApp constructor, route separation, route-map
// creation and public ExtensionApi. Unmounted UI providers/layouts are excluded
// from this registry test; getRouteExtensions and createRouteMap are not mocked.
// A source override lets the isolated Factory recipe prove the pre-fix failure.
const source = process.env.DASHBOARD_REGISTRY_SOURCE || path.join(root, "src/dashboard-app/dashboard-app.tsx")
const boundaries: Record<string, string> = {
  "../providers": "export const Providers=()=>null;",
  "../i18n/translations": "export default {};",
  "./routes/get-route.map": "export const getRouteMap=()=>{throw Error('Router rendering is outside this constructor test')};",
  "./routes/wrap-route-loaders": "export const wrapRouteLoaders=()=>{throw Error('Router rendering is outside this constructor test')};",
  "../components/layout-composer/core-layouts": "export const CORE_LAYOUTS=[];",
  "../../components/utilities/error-boundary": "export const ErrorBoundary=()=>null;",
}
const result = await build({
  stdin: { contents: await readFile(source, "utf8"), loader: "tsx", resolveDir: path.join(root, "src/dashboard-app"), sourcefile: "dashboard-app.tsx" },
  bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic",
  plugins: [{ name: "unmounted-ui-boundaries", setup(builder) {
    builder.onResolve({ filter: /.*/ }, args => {
      if (args.path in boundaries) return { path: args.path, namespace: "unmounted-ui" }
      if (!args.path.startsWith(".") && !path.isAbsolute(args.path)) return { path: import.meta.resolve(args.path), external: true }
    })
    builder.onLoad({ filter: /.*/, namespace: "unmounted-ui" }, args => ({ contents: boundaries[args.path], loader: "js" }))
  } }],
})
stop()
const loaded = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`) as { DashboardApp: new (props: { plugins: DashboardPlugin[] }) => { api: ExtensionApi } }
const Noop = () => null
const plugin = (paths: string[]): DashboardPlugin => ({
  routeModule: { routes: paths.map(path => ({ path, Component: Noop })) },
  widgetModule: { widgets: [] }, menuItemModule: { menuItems: [] },
  formModule: { customFields: {} } as DashboardPlugin["formModule"],
  displayModule: { displays: {} } as DashboardPlugin["displayModule"],
})
test("real extension registry includes absolute settings paths, without adding a second settings prefix", () => {
  const registered = ["/b2b/companies", "/company-lists", "/settings/purchase-rules", "/settings/b2b/company-credit"]
  const app = new loaded.DashboardApp({ plugins: [plugin(registered)] })
  const paths = app.api.getExtensionRoutePaths()
  assert.deepEqual(paths, registered)
  assert.equal(paths.some(path => path.includes("/settings/settings/")), false)
  const menu = buildCommerceMenu("mixed", { b2b: true, extensionRoutes: paths })
  assert.equal(menu.flatMap(section => section.links).some(link => link.to === "/settings/purchase-rules"), false)
  const settings = placeCommerceSettings([], paths.filter(to => to.startsWith("/settings/")).map(to => ({ to })))
  assert.deepEqual(settings.b2b.map(link => link.to), ["/settings/purchase-rules", "/settings/b2b/company-credit"])
})
test("an absent Purchase Rules extension never gains a synthetic menu entry", () => {
  const app = new loaded.DashboardApp({ plugins: [plugin(["/b2b/companies"])] })
  const menu = buildCommerceMenu("mixed", { b2b: true, extensionRoutes: app.api.getExtensionRoutePaths() })
  assert.equal(menu.flatMap(section => section.links).some(link => link.to === "/settings/purchase-rules"), false)
})
