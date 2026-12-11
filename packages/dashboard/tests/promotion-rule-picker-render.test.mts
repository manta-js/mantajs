// Actual native Combobox rendering with server-query and form boundaries.
// This also exercises the props/callbacks delivered by the promotion callsite.
import assert from "node:assert/strict"
import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import test from "node:test"
import { build, stop } from "esbuild"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { record, callable } from "./helpers.mts"

type Fixture = { operator: string; value: string | string[]; hasNextPage: boolean; fetching: boolean; queryDisabled: boolean; props?: Record<string, unknown>; changes: unknown[]; searches: string[]; nextPages: number }
declare global { var __promotionRulePicker: Fixture }
const require = createRequire(import.meta.url)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src")
const url = (specifier: string) => pathToFileURL(require.resolve(specifier)).href
const result = await build({
  entryPoints: [path.join(root, "routes/promotions/common/edit-rules/components/rule-value-form-field/rule-value-form-field.tsx")],
  bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic",
  plugins: [{ name: "rule-picker-boundary", setup(builder) {
    builder.onResolve({ filter: /^file:\/\// }, args => ({ path: args.path, external: true }))
    builder.onResolve({ filter: /\/components\/inputs\/combobox\/combobox\.tsx$/, namespace: "boundary" }, args => ({ path: args.path, namespace: "file" }))
    builder.onResolve({ filter: /^(react(?:\/jsx-runtime)?|@medusajs\/ui|@medusajs\/icons|@ariakit\/react|match-sorter)$/ }, args => ({ path: url(args.path), external: true }))
    builder.onResolve({ filter: /^react-hook-form$|^react-i18next$|components\/common\/form$|components\/inputs\/combobox$|hooks\/api$|hooks\/use-combobox-data$|providers\/commerce-space-provider$/ }, args => ({ path: args.path, namespace: "boundary" }))
    builder.onLoad({ filter: /.*/, namespace: "boundary" }, args => {
      const react = `import React from ${JSON.stringify(url("react"))};`
      const fixture = "globalThis.__promotionRulePicker"
      return { loader: "js", contents:
        args.path === "react-hook-form" ? `export const useWatch=()=>${fixture}.operator;`
        : args.path === "react-i18next" ? "export const useTranslation=()=>({t:key=>key});"
        : args.path.endsWith("common/form") ? `${react} const Div=({children})=>React.createElement('div',null,children); export const Form={Item:Div,Control:Div,ErrorMessage:()=>null,Field:({render})=>render({field:{name:'rules.0.values',value:${fixture}.value,onBlur(){},onChange(value){${fixture}.changes.push(value)}}})};`
        : args.path.endsWith("inputs/combobox") ? `${react} import {Combobox as Native} from ${JSON.stringify(path.join(root,"components/inputs/combobox/combobox.tsx"))}; export const Combobox=React.forwardRef((props,ref)=>{${fixture}.props=props;return React.createElement(Native,{...props,ref});});`
        : args.path.endsWith("hooks/api") ? "export const useStore=()=>({store:{supported_currencies:[{currency_code:'eur'}]},isLoading:false});"
        : args.path.endsWith("commerce-space-provider") ? "export const useCommerceSpace=()=>({sdk:{admin:{}},scope:key=>key});"
        : `export const useComboboxData=()=>({options:[{value:'chosen',label:'Chosen channel'}],searchValue:'search',onSearchValueChange(value){${fixture}.searches.push(value)},disabled:${fixture}.queryDisabled,hasNextPage:${fixture}.hasNextPage,isFetchingNextPage:${fixture}.fetching,fetchNextPage(){${fixture}.nextPages++},fetchStatus:'idle',status:'success',isPending:false,isFetching:false,isError:false,error:null,refetch(){},dataUpdatedAt:123,promise:Promise.resolve()});`,
      }
    })
  } }],
})
stop()
const loaded = record(await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`))
callable(loaded.RuleValueFormField)
const Field = loaded.RuleValueFormField as React.ComponentType<Record<string, unknown>>
Object.defineProperty(globalThis, "IntersectionObserver", { configurable: true, value: class { observe() {} unobserve() {} disconnect() {} } })
function render(overrides: Partial<Fixture> = {}) {
  globalThis.__promotionRulePicker = { operator: "eq", value: "chosen", hasNextPage: true, fetching: false, queryDisabled: false, changes: [], searches: [], nextPages: 0, ...overrides }
  const errors: string[] = [], previous = console.error
  console.error = (...args: unknown[]) => { errors.push(args.map(String).join(" ")) }
  let html: string
  try { html = renderToStaticMarkup(React.createElement(Field, { form: {control:{},formState:{dirtyFields:{}},setValue(){}}, identifier: "rule", scope: "rules", name: "rules.0.values", operator: "rules.0.operator", fieldRule: {attribute:"sales_channel_id",values:globalThis.__promotionRulePicker.value}, attributes: [{id:"sales_channel_id",value:"sales_channel_id",field_type:"select"}], ruleType:"rules" })) }
  finally { console.error = previous }
  assert.ok(globalThis.__promotionRulePicker.props)
  return { html, errors, props: globalThis.__promotionRulePicker.props }
}
test("promotion rule pickers send no React Query metadata to the native input", () => {
  const { html, errors, props } = render()
  assert.deepEqual(errors, [])
  assert.doesNotMatch(html, /fetchstatus|ispending|isfetching|refetch=|dataupdatedat|promise=/i)
  assert.ok(html.includes("Chosen channel"))
  assert.equal(props.value, "chosen")
  assert.equal(props.name, "rules.0.values")
  assert.equal(props.searchValue, "search")
  assert.equal(props.placeholder, "labels.selectValue")
  assert.equal(props.disabled, false)
  assert.deepEqual(Object.keys(props).sort(), ["disabled","fetchNextPage","isFetchingNextPage","name","onBlur","onChange","onSearchValueChange","options","placeholder","searchValue","value"].sort())
  callable(props.onChange); (props.onChange as (value: string) => void)("next")
  callable(props.onSearchValueChange); (props.onSearchValueChange as (value: string) => void)("next search")
  callable(props.fetchNextPage); props.fetchNextPage()
  assert.deepEqual(globalThis.__promotionRulePicker.changes, ["next"])
  assert.deepEqual(globalThis.__promotionRulePicker.searches, ["next search"])
  assert.equal(globalThis.__promotionRulePicker.nextPages, 1)
})
test("rule operator keeps native disabled/value precedence and pagination stops at the last page", () => {
  const { html, props } = render({operator:"",value:["chosen"],hasNextPage:false})
  assert.equal(props.disabled,true)
  assert.equal(props.placeholder,"labels.selectValues")
  assert.equal(props.fetchNextPage,undefined)
  assert.deepEqual(props.value,["chosen"])
  assert.match(html, /<input\b[^>]*disabled=""/)
  const enabled = render({queryDisabled:true,fetching:true})
  assert.equal(enabled.props.disabled,false,"the existing operator gate has final precedence")
  assert.equal(enabled.props.isFetchingNextPage,true)
  assert.equal(enabled.props.fetchNextPage,undefined)
})
