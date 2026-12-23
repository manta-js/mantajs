import assert from "node:assert/strict"
import { createRequire } from "node:module"
import { fileURLToPath } from "node:url"
import path from "node:path"
import fs from "node:fs"
import test from "node:test"
import { build, stop } from "esbuild"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import i18next from "i18next"
import type { OrderPaymentsPresentation } from "../src/lib/order-payments-adapter.ts"

const require = createRequire(import.meta.url)
// The compiled CJS component and its providers must share the same native contexts.
const { I18nextProvider, initReactI18next } = require("react-i18next") as typeof import("react-i18next")
const { MemoryRouter } = require("react-router-dom") as typeof import("react-router-dom")
const source = fileURLToPath(new URL("../src/routes/orders/order-detail/components/order-payment-section/order-payment-section.tsx", import.meta.url))
const built = await build({ entryPoints: [source], bundle: true, write: false, format: "cjs", platform: "node", jsx: "automatic", packages: "external", plugins: [{ name: "unit-host-and-data-boundary", setup(builder) {
  builder.onResolve({ filter: /^virtual:manta\/order-payments-adapter$|hooks\/api$|use-resource-permissions$|commerce-space-provider$/ }, args => ({ path: args.path, namespace: "boundary" }))
  builder.onLoad({ filter: /.*/, namespace: "boundary" }, ({ path: id }) => ({ loader: "js", contents:
    id.startsWith("virtual:") ? "export default ({children})=>children(globalThis.__paymentPresentation||{});"
      : id.endsWith("hooks/api") ? "export const useCapturePayment=()=>({mutateAsync:async()=>{}});export const useAuthorizePaymentSession=()=>({mutateAsync:async()=>{},isPending:false});"
      : id.endsWith("use-resource-permissions") ? "export const useCapturePermissions=()=>({canCreate:true});export const useOrderPermissions=()=>({canUpdate:globalThis.__orderUpdate});export const usePaymentCollectionPermissions=()=>({canUpdate:globalThis.__paymentCollectionUpdate});export const useRefundPermissions=()=>({canCreate:true});"
      : "export const useSpacePath=()=>value=>value;",
  }))
} }] })
const compiled = { exports: {} as { OrderPaymentSection: React.ComponentType<{ order: unknown; plugins: unknown[] }> } }
new Function("require", "module", "exports", "__filename", "__dirname", built.outputFiles[0].text)(require, compiled, compiled.exports, source, path.dirname(source))
stop()
const instance = i18next.createInstance()
await instance.use(initReactI18next).init({ lng: "en", fallbackLng: false, resources: { en: { translation: JSON.parse(fs.readFileSync(new URL("../src/i18n/translations/en.json", import.meta.url), "utf8")) } } })
const { TooltipProvider } = require("@medusajs/ui")
const payment = (id: string, provider_id: string) => ({ id, provider_id, created_at: "2026-12-15T10:00:00Z", amount: 50, currency_code: "eur", captured_at: null, canceled_at: null, refunds: [], captures: [] })
const bank = payment("pay_bank0000001", "pp_bank-transfer_bank"), stripe = payment("pay_card0000002", "pp_stripe_stripe")
const order = { id: "order_native", status: "pending", payment_status: "awaiting", currency_code: "eur", credit_lines: [], payment_collections: [{ id: "paycol_native", amount: 100, captured_amount: 0, refunded_amount: 0, payments: [bank, stripe], payment_sessions: [{ id: "payses_bank", status: "pending_authorization", provider_id: bank.provider_id }, { id: "payses_card", status: "pending_authorization", provider_id: stripe.provider_id }] }] }
function render(presentation: OrderPaymentsPresentation, orderUpdate = true, paymentCollectionUpdate = true) {
  Object.assign(globalThis, { __paymentPresentation: presentation, __orderUpdate: orderUpdate, __paymentCollectionUpdate: paymentCollectionUpdate })
  return renderToStaticMarkup(React.createElement(I18nextProvider, { i18n: instance }, React.createElement(MemoryRouter, null, React.createElement(TooltipProvider, null, React.createElement(compiled.exports.OrderPaymentSection, { order, plugins: [] })))))
}
const actionButtons = (html: string, label: RegExp) => [...html.matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/g)].filter(match => label.test(match[0].replace(/<[^>]*>/g, " "))).length

test("without a host adapter every native provider retains capture and status actions", () => {
  const html = render({})
  assert.equal(actionButtons(html, /Capture/i), 2)
  assert.equal(actionButtons(html, /Check status/i), 2)
  assert.match(html, /Stripe/)
})

test("only explicit Bank native IDs hand their capture and pending status actions to the panel", () => {
  const html = render({ content: React.createElement("p", null, "Record received funds"), handledPaymentIds: [bank.id], handledPendingSessionIds: ["payses_bank"], paymentLabels: { [bank.id]: "Bank transfer" } })
  assert.equal(actionButtons(html, /Capture/i), 1)
  assert.equal(actionButtons(html, /Check status/i), 1)
  assert.match(html, /Record received funds/)
  assert.match(html, /Stripe/)
  assert.match(html, /Bank transfer/)
})

test("unknown handled IDs do not suppress Stripe or other native actions", () => {
  const html = render({ handledPaymentIds: ["pay_foreign"], handledPendingSessionIds: ["payses_foreign"] })
  assert.equal(actionButtons(html, /Capture/i), 2)
  assert.equal(actionButtons(html, /Check status/i), 2)
})

test("checking payment status requires both order and payment collection update permissions", () => {
  for (const [orderUpdate, paymentCollectionUpdate] of [[true, false], [false, true], [false, false]]) {
    const html = render({}, orderUpdate, paymentCollectionUpdate)
    assert.equal(actionButtons(html, /Check status/i), 0)
    assert.match(html, /Stripe/)
  }
})
