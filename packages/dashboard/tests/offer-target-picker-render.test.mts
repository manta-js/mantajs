// Actual native Combobox + hook SSR; only server-query/commerce boundaries are
// fixtures. Query metadata must never become native input attributes.
import assert from "node:assert/strict"
import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import test from "node:test"
import { build, stop } from "esbuild"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { record, callable } from "./helpers.mts"

const require = createRequire(import.meta.url)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src")
// Share the ESM context used by the fixture's imported QueryClientProvider.
const url = (specifier: string) => specifier === "@tanstack/react-query" ? import.meta.resolve(specifier) : pathToFileURL(require.resolve(specifier)).href
const result = await build({
  stdin: { contents: `import {useOfferTargeting} from ${JSON.stringify(path.join(root, "hooks/use-offer-targeting.tsx"))}; export const Fixture=()=>useOfferTargeting().fields; export {OfferPurchaseContext,TargetPicker} from ${JSON.stringify(path.join(root, "hooks/use-offer-targeting.tsx"))};`, resolveDir: root, loader: "tsx" },
  bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic",
  plugins: [{ name: "query-boundary", setup(builder) {
    builder.onResolve({ filter: /^(react(?:\/jsx-runtime)?|@tanstack\/react-query|@medusajs\/ui|@medusajs\/icons|@ariakit\/react|match-sorter)$/ }, args => ({ path: url(args.path), external: true }))
    builder.onResolve({ filter: /react-i18next$|use-combobox-data$|providers\/commerce-space-provider$|providers\/permissions-provider$|lib\/query-client$/ }, args => ({ path: args.path, namespace: "boundary" }))
    builder.onLoad({ filter: /.*/, namespace: "boundary" }, args => ({ loader: "js", contents:
      args.path === "react-i18next" ? "export const useTranslation=()=>({t:key=>({'b2b.offers.companies':'Companies','b2b.offers.groups':'Company groups'}[key]||key)});"
      : args.path.endsWith("permissions-provider") ? "export const usePermissions=()=>({can:()=>globalThis.__offerPickerCanRead !== false,isLoading:false});"
      : args.path.endsWith("query-client") ? "export const queryClient={invalidateQueries:async()=>{}};"
      : args.path.endsWith("commerce-space-provider") ? "export const useCommerceSpace=()=>({space:'b2b',scope:key=>key,sdk:{client:{fetch:async(...args)=>{if(globalThis.__offerPickerFetch)return globalThis.__offerPickerFetch(...args);throw Error('SSR must not request')}}}});"
      : "export const useComboboxData=contract=>{(globalThis.__offerPickerContracts??=[]).push(contract);return ({options:[{value:'A',label:'Company A'}],searchValue:'',onSearchValueChange(){},disabled:false,isPending:false,isFetching:false,isError:false,error:null,hasNextPage:false,isFetchingNextPage:false,fetchNextPage(){},refetch(){},promise:Promise.resolve()});};",
    }))
  } }],
})
const loaded = record(await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`))
callable(loaded.Fixture)
type PickerContract = { queryKey: unknown[]; enabled: boolean; keepPreviousOptions: boolean; queryFn: (params: { q?: string; limit?: number; offset?: number }) => Promise<unknown> }
declare global {
  var __offerPickerCanRead: boolean
  var __offerPickerContracts: PickerContract[]
  var __offerPickerFetch: ((path: string, options: { query: Record<string, unknown> }) => Promise<unknown>) | undefined
}
// The native Combobox constructs its observer during render; SSR has no DOM.
// Supply only this browser primitive, leaving all native input rendering intact.
Object.defineProperty(globalThis, "IntersectionObserver", { configurable: true, value: class { observe() {} unobserve() {} disconnect() {} } })
const Fixture = loaded.Fixture as React.ComponentType
stop()
test("target picker passes only native input/search/pagination props to Combobox", () => {
  const errors: string[] = []
  const previous = console.error
  console.error = (...args: unknown[]) => { errors.push(args.map(String).join(" ")) }
  let html: string
  try { html = renderToStaticMarkup(React.createElement(QueryClientProvider, { client: new QueryClient({ defaultOptions: { queries: { gcTime: 0, retry: false } } }) }, React.createElement(Fixture))) }
  finally { console.error = previous }
  assert.ok(html.includes('aria-label="Companies"'))
  assert.ok(html.includes('aria-label="Company groups"'))
  assert.doesNotMatch(html, /ispending|isfetching|hasnextpage|refetch=|promise=/i)
  assert.deepEqual(errors, [], "React must receive no unknown Query props on DOM inputs")
})

test("directory permissions keep the native pickers read only without a form error", () => {
  globalThis.__offerPickerCanRead = false
  try {
    const html = renderToStaticMarkup(React.createElement(QueryClientProvider, { client: new QueryClient({ defaultOptions: { queries: { gcTime: 0, retry: false } } }) }, React.createElement(Fixture)))
    assert.equal((html.match(/<input\b(?=[^>]*disabled="")[^>]*>/g) || []).length, 2)
    assert.ok(html.includes("b2b.offers.readOnly"))
    assert.ok(!html.includes('role="alert"'))
  } finally { globalThis.__offerPickerCanRead = true }
})

test("a reachable personal-only legacy offer shows its persisted context without changing it", () => {
  callable(loaded.OfferPurchaseContext)
  const Context=loaded.OfferPurchaseContext as React.ComponentType<{commerce:string;onChange:(value:string)=>void}>
  const changes:string[]=[]
  const html=renderToStaticMarkup(React.createElement(Context,{commerce:"b2c",onChange:value=>changes.push(value)}))
  assert.ok(html.includes("b2b.offers.personal"));assert.ok(html.includes("b2b.offers.legacyPersonalHint"))
  assert.deepEqual(changes,[],"rendering an existing context is not a request to normalize it")
})

test("persisted direct-plus-group chips stay removable without dirtying the form; Company queries use fixed exclusions", async () => {
  callable(loaded.TargetPicker)
  const Picker = loaded.TargetPicker as React.ComponentType<{ collection: string; label: string; value: {id:string;name:string}[]; onChange: (value: unknown) => void; readOnly: boolean; excludedGroupIds: string[] }>
  const changes: unknown[] = []
  globalThis.__offerPickerContracts = []
  const html = renderToStaticMarkup(React.createElement(Picker, { collection: "companies", label: "Companies", value: [{ id: "A", name: "Persisted Company A" }], onChange: value => changes.push(value), readOnly: false, excludedGroupIds: ["G2", "G1"] }))
  assert.ok(html.includes('aria-label="Remove Company A"') || html.includes('aria-label="Remove Persisted Company A"'))
  assert.deepEqual(changes, [], "rendering an existing redundant selection must not remove it")
  const contract = globalThis.__offerPickerContracts.at(-1)!
  assert.equal(contract.keepPreviousOptions, false, "stale choices from an earlier group set must never flash during refetch")
  const calls: unknown[] = []
  globalThis.__offerPickerFetch = async (path, options) => { calls.push({ path, query: options.query }); return {companies:[],count:0,limit:10,offset:20} }
  try { await contract.queryFn({ q: "Company B", limit: 10, offset: 20 }) }
  finally { globalThis.__offerPickerFetch = undefined }
  assert.deepEqual(calls, [{ path: "/admin/b2b/offer-company-options", query: { q: "Company B", limit: 10, offset: 20, exclude_company_group_ids: '["G1","G2"]', exclude_company_ids: '["A"]' } }])
})
