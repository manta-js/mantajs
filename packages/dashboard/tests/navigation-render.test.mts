// Render the real recursive navigation; layout storage and shortcuts are fixtures.
import { createRequire } from "node:module"
import assert from "node:assert/strict"
import { fileURLToPath, pathToFileURL } from "node:url"
import test from "node:test"
import { build, stop } from "esbuild"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { MemoryRouter } from "react-router-dom"

declare global { var __navigationLayout: { editMode: boolean; hidden: string[]; reverse: boolean } }
const require = createRequire(import.meta.url);
const result = await build({
  entryPoints: [fileURLToPath(new URL("../src/components/layout/nav-item/nav-item.tsx", import.meta.url))],
  bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic",
  plugins: [{ name: "layout-boundary", setup(builder) {
    builder.onResolve({ filter: /^(react(?:\/jsx-runtime)?|react-router-dom|radix-ui|@medusajs\/ui|@medusajs\/icons|@dnd-kit\/.*)$/ }, args => ({ path: args.path === "@medusajs/ui" ? pathToFileURL(require.resolve(args.path)).href : import.meta.resolve(args.path), external: true }))
    builder.onResolve({ filter: /use-layout-edit$/ }, () => ({ path: "layout", namespace: "boundary" }))
    builder.onResolve({ filter: /keybind-provider\/hooks$/ }, () => ({ path: "shortcuts", namespace: "boundary" }))
    builder.onResolve({ filter: /conditional-tooltip$/ }, () => ({ path: "tooltip", namespace: "boundary" }))
    builder.onResolve({ filter: /^react-i18next$/ }, () => ({ path: "translations", namespace: "boundary" }))
    builder.onLoad({ filter: /.*/, namespace: "boundary" }, args => ({ loader: "js", contents:
      args.path === "layout" ? `export const useLayoutEdit = () => ({editMode: globalThis.__navigationLayout.editMode, orderChildren: items => globalThis.__navigationLayout.reverse ? [...items].reverse() : items, isHidden: id => globalThis.__navigationLayout.hidden.includes(id), setChildrenOrder() {}, toggleHidden() {}});`
      : args.path === "shortcuts" ? "export const useGlobalShortcuts = () => [];"
      : args.path === "translations" ? "export const useTranslation = () => ({t: key => key});"
      : "export const ConditionalTooltip = ({children}) => children;",
    }))
  } }],
})
const loaded = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`)
stop()
const tree = { label: "Orders", to: "/b2b/orders", items: [{ label: "Sales proposals", to: "/b2b/sales-proposals", items: [{ label: "Drafts", to: "/b2b/draft-orders" }, { label: "Other", to: "/b2b/sales-proposals/other" }] }] }
function render(editMode = false, hidden: string[] = [], reverse = false) {
  globalThis.__navigationLayout = { editMode, hidden, reverse }
  return renderToStaticMarkup(React.createElement(MemoryRouter, { initialEntries: ["/b2b/draft-orders"] }, React.createElement(loaded.NavItem, tree)))
}
test("an active third level renders under both expanded ancestors with an accessible toggle", () => {
  const html = render()
  for (const label of ["Orders", "Sales proposals", "Drafts"]) assert.ok(html.includes(label))
  assert.match(html, /aria-expanded="true"/)
  assert.match(html, /aria-label="Sales proposals"/)
  assert.match(html, /href="\/b2b\/draft-orders"/)
})
test("saved third-level hide and sibling order are applied", () => {
  const hidden = render(false, ["nav-child:/b2b/sales-proposals:/b2b/draft-orders"])
  assert.ok(!hidden.includes('href="/b2b/draft-orders"'))
  const reversed = render(false, [], true)
  assert.ok(reversed.indexOf('href="/b2b/sales-proposals/other"') < reversed.indexOf('href="/b2b/draft-orders"'))
})
test("layout editing exposes hidden descendants and their own reorder/hide controls", () => {
  const html = render(true, ["nav-child:/b2b/sales-proposals:/b2b/draft-orders"])
  assert.ok(html.includes('href="/b2b/draft-orders"'))
  assert.ok(html.includes('aria-label="actions.show"'))
  assert.ok((html.match(/aria-label="layout.dragToReorder"/g) || []).length >= 3)
})

test("a parent container has no denied resource link while its child stays navigable", () => {
 globalThis.__navigationLayout = { editMode: false, hidden: [], reverse: false }
 const html = renderToStaticMarkup(React.createElement(MemoryRouter, { initialEntries: ["/b2b/invitations"] }, React.createElement(loaded.NavItem, { label: "Buyers", to: "/b2b/buyers", containerOnly: true, items: [{label: "Team invitations", to: "/b2b/invitations"}] })))
 assert.doesNotMatch(html, /href="\/b2b\/buyers"/)
 assert.match(html, /href="\/b2b\/invitations"/)
})

test("SD-01 Sales has flat links with a single active intent", () => {
  globalThis.__navigationLayout = { editMode: false, hidden: [], reverse: false }
  const to = "/b2b/sales-proposals"
  const desk = {label:"Sales Desk",to,items:["quote","assistance"].map(intent => ({label:intent,to:to+"?intent="+intent}))}
  const html = renderToStaticMarkup(React.createElement(MemoryRouter, {initialEntries:[to+"?offset=10&intent=quote"]}, React.createElement(loaded.NavItem, { label: "Sales", to: "/b2b/sales", containerOnly: true, items: desk.items })))
  assert.ok(!html.includes('href="/b2b/sales"'))
  assert.ok(!html.includes('href="/b2b/sales-proposals"'))
  assert.equal(html.split("<ul").length, 2)
  assert.ok(!html.includes("offset=10"))
  const active = (html.match(/<a [^>]+>/g) ?? []).filter(tag=>tag.includes('aria-current="page"'))
  assert.equal(active.length,1)
  assert.ok(active[0]?.includes("?intent=quote"))
})
