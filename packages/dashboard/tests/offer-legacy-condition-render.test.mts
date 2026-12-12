import assert from "node:assert/strict"
import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import test from "node:test"
import { build, stop } from "esbuild"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { record, callable } from "./helpers.mts"

const require = createRequire(import.meta.url)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src")
const result = await build({
  entryPoints: [path.join(root, "routes/promotions/common/edit-rules/components/rules-form-field/rules-form-field.tsx")],
  bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic",
  plugins: [{ name: "legacy-rule-boundaries", setup(builder) {
    builder.onResolve({ filter: /^(react(?:\/jsx-runtime)?|@medusajs\/ui|@medusajs\/icons)$/ }, args => ({ path: pathToFileURL(require.resolve(args.path)).href, external: true }))
    builder.onResolve({ filter: /^react-hook-form$|^react-i18next$|components\/common\/form$|hooks\/api\/promotions$|hooks\/use-document-direction$|providers\/commerce-space-provider$|^\.\.\/rule-value-form-field$/ }, args => ({ path: args.path, namespace: "boundary" }))
    builder.onLoad({ filter: /.*/, namespace: "boundary" }, args => ({ loader: "js", contents:
      args.path === "react-hook-form" ? "export const useFieldArray=()=>({fields:[{id:'legacy',attribute:'customer.groups.id',operator:'in',values:['group'],required:false}],append(){},remove(){},update(){},replace(){}}); export const useWatch=({name})=>name==='type'?'standard':name==='application_method.type'?'fixed':'order';"
      : args.path === "react-i18next" ? "export const useTranslation=()=>({t:key=>key});"
      : args.path.endsWith("commerce-space-provider") ? "export const useCommerceSpace=()=>({space:'b2b'});"
      : args.path.endsWith("use-document-direction") ? "export const useDocumentDirection=()=> 'ltr';"
      : args.path.endsWith("common/form") ? "export const Form={Field:()=>{throw Error('Legacy condition must not render editable fields')}};"
      : args.path.endsWith("rule-value-form-field") ? "export const RuleValueFormField=()=>{throw Error('Legacy condition must not query personal group values')};"
      : "export const usePromotionRuleAttributes=()=>({attributes:[]}); export const usePromotionRules=()=>({rules:[{id:'legacy',attribute:'customer.groups.id',values:[{value:'group',label:'Trusted retailers'}]}],isLoading:false});",
    }))
  } }],
})
stop()
const loaded = record(await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`))
callable(loaded.RulesFormField)
const Rules = loaded.RulesFormField as React.ComponentType<{ form: unknown; ruleType: string; promotion: { id: string }; formType: string }>
test("the native conditions section shows an active legacy rule, its names and an explicit read-only warning", () => {
  const html = renderToStaticMarkup(React.createElement(Rules, { form: { control: {}, getValues: () => ({ type: "standard", application_method: { target_type: "order" } }), resetField() {} }, ruleType: "rules", promotion: { id: "promo" }, formType: "edit" }))
  assert.ok(html.includes("b2b.offers.legacyTitle"))
  assert.ok(html.includes("Trusted retailers"))
  assert.ok(html.includes("b2b.offers.legacyHint"))
  assert.ok(!html.includes("promotions.form.selectAttribute"))
  assert.ok(!html.includes('role="combobox"'))
})
