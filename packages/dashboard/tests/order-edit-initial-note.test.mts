import assert from "node:assert/strict"
import { createRequire } from "node:module"
import { fileURLToPath, pathToFileURL } from "node:url"
import test from "node:test"
import { build, stop } from "esbuild"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
const require = createRequire(import.meta.url)
const react = pathToFileURL(require.resolve("react")).href
const rhf = pathToFileURL(require.resolve("react-hook-form")).href
const ui = pathToFileURL(require.resolve("@medusajs/ui")).href
declare global { var __editInitial: { forms: { note: unknown; notification: unknown; loading: boolean }[]; inputs: { name: string; value: unknown }[] } }
const built = await build({
  entryPoints: [fileURLToPath(new URL("../src/routes/orders/order-create-edit/components/order-edit-create-form/order-edit-create-form.tsx", import.meta.url))],
  bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic",
  plugins: [{ name: "native-form-and-mutation-boundaries", setup(builder) {
    builder.onResolve({ filter: /^file:\/\// }, args => ({ path: args.path, external: true }))
    builder.onResolve({ filter: /^react(?:\/jsx-runtime)?$/ }, args => ({ path: pathToFileURL(require.resolve(args.path)).href, external: true }))
    builder.onResolve({ filter: /^react-hook-form$/ }, () => ({ path: "rhf", namespace: "boundary" }))
    builder.onResolve({ filter: /^@medusajs\/ui$/ }, () => ({ path: "ui", namespace: "boundary" }))
    builder.onResolve({ filter: /^react-i18next$/ }, () => ({ path: "translation", namespace: "boundary" }))
    builder.onResolve({ filter: /components\/common\/form$/ }, () => ({ path: "form", namespace: "boundary" }))
    builder.onResolve({ filter: /components\/modals$/ }, () => ({ path: "modal", namespace: "boundary" }))
    builder.onResolve({ filter: /keybound-form$/ }, () => ({ path: "keybound", namespace: "boundary" }))
    builder.onResolve({ filter: /hooks\/api\/(order-edits|orders)$/ }, () => ({ path: "api", namespace: "boundary" }))
    builder.onResolve({ filter: /money-amount-helpers$/ }, () => ({ path: "money", namespace: "boundary" }))
    builder.onResolve({ filter: /^\.\/order-edit-items-section$/ }, () => ({ path: "items", namespace: "boundary" }))
    builder.onLoad({ filter: /.*/, namespace: "boundary" }, args => ({ loader: "js", contents:
      args.path === "rhf" ? `export * from ${JSON.stringify(rhf)};import {useForm as realUseForm} from ${JSON.stringify(rhf)};export const useForm=options=>{const form=realUseForm(options);globalThis.__editInitial.forms.push({note:form.getValues('note'),notification:form.getValues('send_notification'),loading:form.formState.isLoading});return form;};`
      : args.path === "ui" ? `export * from ${JSON.stringify(ui)};import React from ${JSON.stringify(react)};import {Input as NativeInput} from ${JSON.stringify(ui)};export const Input=props=>{globalThis.__editInitial.inputs.push({name:props.name,value:props.value});return React.createElement(NativeInput,props)};export const usePrompt=()=>async()=>true;`
      : args.path === "translation" ? "export const useTranslation=()=>({t:key=>key});"
      : args.path === "form" ? `import React from ${JSON.stringify(react)};import {useController} from ${JSON.stringify(rhf)};const Box=({children})=>React.createElement('div',null,children);export const Form={Field:({name,control,render})=>render(useController({name,control})),Item:Box,Control:Box,Label:Box,Hint:Box,ErrorMessage:()=>null};`
      : args.path === "modal" ? `import React from ${JSON.stringify(react)};import {FormProvider} from ${JSON.stringify(rhf)};const Box=({children})=>React.createElement('div',null,children);export const RouteFocusModal={Form:({form,children})=>React.createElement(FormProvider,form,children),Header:Box,Body:Box,Footer:Box,Title:Box,Description:Box,Close:Box};export const useRouteModal=()=>({handleSuccess(){}});`
      : args.path === "keybound" ? `import React from ${JSON.stringify(react)};export const KeyboundForm=({children})=>React.createElement('form',null,children);`
      : args.path === "api" ? "const mutation=()=>({isPending:false,mutateAsync:async()=>{throw Error('No mutation expected during initial render')}});export const useCancelOrderEdit=mutation;export const useRequestOrderEdit=mutation;export const useUpdateOrderChange=mutation;"
      : args.path === "money" ? "export const getStylizedAmount=()=>'';"
      : "export const OrderEditItemsSection=()=>null;",
    }))
    builder.onResolve({ filter: /^[^./]/ }, args => ({ path: pathToFileURL(require.resolve(args.path)).href, external: true }))
  } }],
})
const { OrderEditCreateForm } = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`)
stop()

test("native Order Edit note is controlled from its first React Hook Form render and stays defined after microtasks", async () => {
  globalThis.__editInitial = { forms: [], inputs: [] }
  const props = { order: { id: "order_A", currency_code: "eur", total: 0 }, preview: { id: "order_A", total: 0, summary: { pending_difference: 0 }, order_change: { id: "change_A" } } }
  const first = renderToStaticMarkup(React.createElement(OrderEditCreateForm, props))
  assert.ok(first.includes('name="note"'))
  assert.deepEqual(globalThis.__editInitial.forms, [{ note: "", notification: false, loading: false }])
  assert.deepEqual(globalThis.__editInitial.inputs, [{ name: "note", value: "" }])
  await Promise.resolve()
  await new Promise<void>(resolve => setImmediate(resolve))
  const second = renderToStaticMarkup(React.createElement(OrderEditCreateForm, props))
  assert.ok(second.includes('name="note"'))
  assert.deepEqual(globalThis.__editInitial.forms, [{ note: "", notification: false, loading: false }, { note: "", notification: false, loading: false }])
  assert.deepEqual(globalThis.__editInitial.inputs.map(input => input.value), ["", ""])
})
