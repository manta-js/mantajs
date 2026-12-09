import assert from "node:assert/strict"
import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import test from "node:test"
import { build, stop } from "esbuild"
import { record, callable } from "./helpers.mts"
import type { ComponentType } from "react"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { createMemoryRouter, RouterProvider } from "react-router-dom"

const require = createRequire(import.meta.url)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const result = await build({
  entryPoints: [path.join(root, "src/components/layout/shell/breadcrumbs.tsx")],
  bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic",
  plugins: [{ name: "render-boundaries", setup(builder) {
    builder.onResolve({ filter: /^(react|react\/jsx-runtime|react-router-dom)$/ }, args => ({ path: pathToFileURL(require.resolve(args.path)).href, external: true }))
    builder.onResolve({ filter: /^(@medusajs\/icons|@medusajs\/ui|react-i18next)$/ }, args => ({ path: args.path, namespace: "stub" }))
    builder.onLoad({ filter: /.*/, namespace: "stub" }, args => ({ contents: ({
      "@medusajs/icons": "export const TriangleRightMini = () => null",
      "@medusajs/ui": "export const clx = () => ''",
      "react-i18next": "export const useTranslation = () => ({ t: (_, options) => options.defaultValue })",
    } as Record<string, string>)[args.path], loader: "js" }))
  } }],
})
stop()
const loaded: unknown = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`)
const rawBreadcrumbs = record(loaded).Breadcrumbs
callable(rawBreadcrumbs)
const Breadcrumbs = rawBreadcrumbs as ComponentType
for (const [prefix, resource, context] of [["", "products", "Catalogue"], ["", "orders", "B2C"], ["/b2b", "campaigns", "B2B"]]) {
  test(`rendered ${prefix}/${resource} detail shows its context and working parent links`, () => {
    const base = `${prefix}/${resource}`
    const router = createMemoryRouter([{
      path: "/", Component: Breadcrumbs, children: [{
        path: base.slice(1), handle: { breadcrumb: () => resource },
        children: [{ path: ":id", handle: { breadcrumb: () => "Resource name" },
          children: [{ path: "edit", handle: { breadcrumb: () => "Edit" } }],
        }],
      }],
      handle: undefined,
    }], { initialEntries: [`${base}/id/edit`] })
    const html = renderToStaticMarkup(React.createElement(RouterProvider, { router }))
    assert.ok(html.includes(context), html)
    assert.ok(html.includes('href="' + (prefix ? "/b2b/orders" : resource === "products" ? "/products" : "/orders") + '"'), html)
    assert.ok(html.includes('href="' + base + '"'), html)
    assert.ok(html.includes('href="' + base + '/id"'), html)
    assert.ok(html.includes("Resource name"), html)
    assert.ok(html.includes("Edit"), html)
  })
}
