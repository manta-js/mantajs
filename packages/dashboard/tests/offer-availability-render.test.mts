// Native price-list configuration form with SDK/modal boundaries. This verifies
// the native field/slot contract, not a merchant browser journey.
import assert from "node:assert/strict"
import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import test from "node:test"
import { build, stop } from "esbuild"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { record, callable } from "./helpers.mts"

declare global { var __offerAvailabilitySpace: "b2b" | "b2c"; var __offerAvailabilityRemoveLegacy: boolean }
const require = createRequire(import.meta.url)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src")
const url = (specifier: string) => pathToFileURL(require.resolve(specifier)).href
const result = await build({
  entryPoints: [path.join(root, "routes/price-lists/price-list-configuration/components/price-list-configuration-form/price-list-configuration-form.tsx")],
  bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic",
  plugins: [{ name: "native-form-boundaries", setup(builder) {
    builder.onResolve({ filter: /^file:\/\// }, args => ({ path: args.path, external: true }))
    builder.onResolve({ filter: /^(react(?:\/jsx-runtime)?|@medusajs\/ui|@medusajs\/icons|zod|@hookform\/resolvers\/zod)$/ }, args => ({ path: url(args.path), external: true }))
    builder.onResolve({ filter: /^react-hook-form$/ }, args => ({ path: args.path, namespace: "hook-form" }))
    builder.onResolve({ filter: /react-i18next$|providers\/commerce-space-provider$|hooks\/use-offer-targeting$|hooks\/api\/price-lists$|components\/modals$|stacked-drawer$|stacked-modal-provider$|keybound-form$|price-list-customer-group-rule-form$/ }, args => ({ path: args.path, namespace: "boundary" }))
    builder.onLoad({ filter: /.*/, namespace: "hook-form" }, () => ({loader:"js",contents:`export * from ${JSON.stringify(url("react-hook-form"))}; import {useForm as Native} from ${JSON.stringify(url("react-hook-form"))}; export const useForm=options=>Native({...options,defaultValues:{...options.defaultValues,remove_legacy_customer_group_rule:!!globalThis.__offerAvailabilityRemoveLegacy}});`}))
    builder.onLoad({ filter: /.*/, namespace: "boundary" }, args => {
      const imports = `import React from ${JSON.stringify(url("react"))}; import {FormProvider} from ${JSON.stringify(url("react-hook-form"))};`
      const div = "const Div=({children})=>React.createElement('div',null,children);"
      let contents = ""
      if (args.path === "react-i18next") contents = "export const useTranslation=()=>({t:key=>key});"
      else if (args.path.endsWith("commerce-space-provider")) contents = "export const useCommerceSpace=()=>({space:globalThis.__offerAvailabilitySpace});"
      else if (args.path.endsWith("use-offer-targeting")) contents = `${imports} export const useOfferTargeting=()=>({fields:React.createElement('div',{'data-company-availability':'true'},'Company availability'),loading:false,error:null,dirty:false,save:async()=>undefined});`
      else if (args.path.endsWith("api/price-lists")) contents = "export const useUpdatePriceList=()=>({mutateAsync:async()=>({})});"
      else if (args.path.endsWith("stacked-modal-provider")) contents = "export const useStackedModal=()=>({setIsOpen(){}});"
      else if (args.path.endsWith("price-list-customer-group-rule-form")) contents = "export const PriceListCustomerGroupRuleForm=()=>null;"
      else if (args.path.endsWith("stacked-drawer")) contents = `${imports}${div} export const StackedDrawer=Object.assign(Div,{Trigger:Div,Content:()=>null,Header:Div,Title:Div,Description:Div});`
      else if (args.path.endsWith("keybound-form")) contents = `${imports} export const KeyboundForm=({children,...props})=>React.createElement('form',props,children);`
      else contents = `${imports}${div} export const RouteDrawer={Form:({form,children})=>React.createElement(FormProvider,form,children),Description:Div,Body:Div,Footer:Div,Close:Div}; export const useRouteModal=()=>({handleSuccess(){}});`
      return { loader: "js", contents }
    })
  } }],
})
const loaded = record(await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`))
callable(loaded.PriceListConfigurationForm)
const Form = loaded.PriceListConfigurationForm as React.ComponentType<{ priceList: unknown; customerGroups: unknown[] }>
stop()
function render(space: "b2b" | "b2c", rules: Record<string, string[]> = {}, removeLegacy = false) {
  globalThis.__offerAvailabilityRemoveLegacy = removeLegacy
  globalThis.__offerAvailabilitySpace = space
  return renderToStaticMarkup(React.createElement(Form, { priceList: { id: "list", rules, starts_at: null, ends_at: null }, customerGroups: [] }))
}
test("business configuration edits companies in the native availability slot", () => {
  const html = render("b2b")
  assert.equal((html.match(/data-company-availability/g) || []).length, 1)
  assert.doesNotMatch(html, /Edit company availability in/)
  for (const label of ["priceLists.fields.startsAt.label", "priceLists.fields.endsAt.label", "actions.cancel", "actions.save"]) assert.ok(html.includes(label), label)
})
test("personal configuration retains the native customer-group availability editor", () => {
  const html = render("b2c")
  assert.doesNotMatch(html, /data-company-availability|Company availability/)
  assert.ok(html.includes("priceLists.fields.customerAvailability.label"))
  for (const label of ["priceLists.fields.startsAt.label", "priceLists.fields.endsAt.label", "actions.cancel", "actions.save"]) assert.ok(html.includes(label), label)
})

test("a business legacy personal condition is visible and requires explicit removal", () => {
  const html = render("b2b", { "customer.groups.id": ["private-group-id"] })
  assert.ok(html.includes("b2b.offers.legacyTitle"))
  assert.ok(html.includes("b2b.offers.legacyHint"))
  assert.ok(html.includes("actions.remove"))
  assert.ok(!html.includes("private-group-id"), "an internal group ID is not a readable label")
})

test("a pending legacy removal stays visible with Undo until the native form is saved", () => {
  const html = render("b2b", { "customer.groups.id": ["private-group-id"] }, true)
  for(const key of ["b2b.offers.legacyTitle","b2b.offers.legacyGroupCount","b2b.offers.legacyRemovalPending","b2b.offers.undoRemoval"]) assert.ok(html.includes(key),key)
  assert.ok(!html.includes("private-group-id"))
  const restored = render("b2b", {"customer.groups.id":["private-group-id"]})
  assert.ok(restored.includes("b2b.offers.legacyHint"));assert.ok(!restored.includes("b2b.offers.legacyRemovalPending"))
})
