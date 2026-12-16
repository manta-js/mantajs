import assert from "node:assert/strict"
import { createRequire, Module } from "node:module"
import { dirname } from "node:path"
import { fileURLToPath } from "node:url"
import test from "node:test"
import { build, stop } from "esbuild"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"

const require = createRequire(import.meta.url)
const source = fileURLToPath(new URL("../application/apps/backend/src/admin/components/order-documents-summary.tsx", import.meta.url))
const output = await build({ entryPoints: [source], bundle: true, write: false, format: "cjs", platform: "node", jsx: "automatic", packages: "external" })
const compiled = new Module(source, undefined)
compiled.filename = source
compiled.paths = Module._nodeModulePaths(dirname(fileURLToPath(import.meta.url)))
compiled._compile(output.outputFiles[0].text, source)
stop()
const { OrderDocumentsSummary } = compiled.exports
assert.equal(typeof OrderDocumentsSummary, "function")
const { TooltipProvider } = require("@medusajs/ui")
const ready = [
  { id: "doc_pdf", filename: "Invoice-FR-2026-001.pdf", format: "pdf", status: "ready", created_at: "2026-12-15T10:00:00.000Z", metadata: {} },
  { id: "doc_xlsx", filename: "Order-lines.xlsx", format: "xlsx", status: "ready", created_at: "2026-12-15T11:00:00.000Z", metadata: {} },
]
function render(props = {}) {
  return renderToStaticMarkup(React.createElement(TooltipProvider, null,
    React.createElement(OrderDocumentsSummary, { documents: [], loading: false, error: "", busy: null, onDownload() { throw new Error("Download must never execute during render") }, ...props })))
}
const text = html => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ")
const buttons = html => [...html.matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/g)].map(match => match[0])

test("empty summary shows only its heading and a simple empty state", () => {
  const html = render()
  assert.match(text(html), /Documents/)
  assert.match(text(html), /No documents/)
  assert.equal(buttons(html).length, 0)
  assert.doesNotMatch(text(html), /refresh|generate|fulfillment|previous|next page/i)
  assert.doesNotMatch(html, /<table\b/)
})

test("loading and failed reads are distinct from an empty collection", () => {
  const loading = render({ loading: true })
  assert.match(text(loading), /loading/i)
  assert.doesNotMatch(text(loading), /No documents/)
  const failed = render({ error: "Documents temporarily unavailable" })
  assert.match(failed, /role="alert"/)
  assert.match(text(failed), /load documents/i)
  assert.doesNotMatch(text(failed), /No documents/)
  assert.equal(buttons(failed).length, 0)
})

test("ready PDF and spreadsheet rows retain filename, format, date and download action", () => {
  const html = render({ documents: ready })
  for (const document of ready) assert.ok(text(html).includes(document.filename))
  assert.match(text(html), /PDF/)
  assert.match(text(html), /XLSX/)
  assert.match(text(html), /2026/)
  const actions = buttons(html)
  assert.equal(actions.length, 2)
  for (const action of actions) {
    assert.match(action, /download/i)
    assert.doesNotMatch(action, /\sdisabled(?:=|\s|>)/)
  }
  assert.doesNotMatch(html, /<table\b/)
})

test("pending and failed jobs remain visible without an invalid download action", () => {
  const html = render({ documents: [
    { ...ready[0], id: "queued", filename: "Packing-slip.pdf", status: "queued" },
    { ...ready[1], id: "failed", filename: "Export-failed.xlsx", status: "failed" },
  ] })
  assert.match(text(html), /Packing-slip\.pdf/)
  assert.match(text(html), /Export-failed\.xlsx/)
  assert.match(text(html), /generating/i)
  assert.match(text(html), /failed/i)
  assert.equal(buttons(html).filter(action => !/\sdisabled(?:=|\s|>)/.test(action)).length, 0)
})

test("an in-flight download disables submission until it completes", () => {
  const html = render({ documents: ready, busy: "doc_pdf" })
  const actions = buttons(html)
  assert.equal(actions.length, 2)
  assert.ok(actions.some(action => /\sdisabled(?:=|\s|>)/.test(action)))
})


test("the native widget registers one compact sidebar block and server-renders safely", async () => {
  const entry = fileURLToPath(new URL("../application/apps/backend/src/admin/widgets/order-documents.tsx", import.meta.url))
  const built = await build({ entryPoints: [entry], bundle: true, write: false, format: "cjs", platform: "node", jsx: "automatic", packages: "external" })
  const widget = new Module(entry, undefined)
  widget.filename = entry
  widget.paths = Module._nodeModulePaths(dirname(fileURLToPath(import.meta.url)))
  widget._compile(built.outputFiles[0].text, entry)
  stop()
  assert.equal(widget.exports.config.zone, "order.details.side")
  assert.equal(widget.exports.config.id, "manta:order-documents-compact")
  const html = renderToStaticMarkup(React.createElement(TooltipProvider, null,
    React.createElement(widget.exports.default, { data: { id: "order_native_fixture" } })))
  assert.match(text(html), /Documents/)
  assert.match(text(html), /loading/i)
  assert.doesNotMatch(text(html), /refresh|generate|fulfillment|previous|next page/i)
})
