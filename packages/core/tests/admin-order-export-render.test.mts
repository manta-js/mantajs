// Component/hook unit tests only: no backend, browser journey, or export job.
// Real React renders the production components; the DataTable boundary invokes
// their actual search/filter/sort/page callbacks to set active table state.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import test from 'node:test'
import { build, stop } from 'esbuild'
import type { Plugin } from 'esbuild'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
interface ExportRenderState {
  q: string
  filters: Record<string, string[]>
  sorting: { id: string; desc: boolean }
  page: number
}
interface CompanySelection { id: string; name: string }
type CommerceSpace = 'b2b' | 'b2c'
interface RemoteTableProps {
  path: string
  collection: string
  title: string
  columns: unknown[]
  actions?: React.ReactNode
}
interface OrderQueryResult {
  searchParams: Record<string, unknown> & { q?: string; company_id?: string; status?: string[]; order?: string; region_id?: string[] }
  raw: Record<string, string | undefined>
}
declare global {
  var __exportRenderState: ExportRenderState
  var __exportCompanies: CompanySelection[]
  var __exportSpace: CommerceSpace
}

function moduleRecord(value: unknown): Record<string, unknown> {
  assert.ok(typeof value === 'object' && value !== null)
  return value as Record<string, unknown>
}
function component<Props extends object>(value: unknown): React.ComponentType<Props> {
  assert.equal(typeof value, 'function', 'bundled module must export a React component')
  return value as React.ComponentType<Props>
}
function orderQueryResult(value: unknown): OrderQueryResult {
  const result = moduleRecord(value)
  const searchParams = moduleRecord(result.searchParams)
  const raw = moduleRecord(result.raw)
  for (const key of ['q', 'company_id', 'order']) {
    assert.ok(searchParams[key] === undefined || typeof searchParams[key] === 'string')
  }
  for (const key of ['status', 'region_id']) {
    const values = searchParams[key]
    assert.ok(values === undefined || Array.isArray(values) && values.every((item: unknown) => typeof item === 'string'))
  }
  for (const value of Object.values(raw)) assert.ok(value === undefined || typeof value === 'string')
  return { searchParams, raw } as OrderQueryResult
}

const require = createRequire(import.meta.url)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const reactURL = pathToFileURL(require.resolve('react')).href
const ui = `
import { jsx } from 'react/jsx-runtime';
const Box = ({children}) => jsx('div', {children});
export const Container=Box, Heading=Box, Text=Box, StatusBadge=Box, Badge=Box, Label=Box, Skeleton=Box, Input=Box, Select=Box;
export const Button=({children,asChild}) => asChild ? children : jsx('button', {children});
export const createDataTableColumnHelper=()=>({accessor:()=>({})});
export const DataTable=Object.assign(Box, {Toolbar:Box, FilterMenu:()=>null, SortingMenu:()=>null, Search:()=>null, ColumnVisibilityMenu:()=>null, Table:()=>null, Pagination:()=>null});
export function useDataTable(options) {
  const seed=globalThis.__exportRenderState;
  if (options.search && options.search.state!==seed.q) options.search.onSearchChange(seed.q);
  if (options.filtering && JSON.stringify(options.filtering.state)!==JSON.stringify(seed.filters)) options.filtering.onFilteringChange(seed.filters);
  if (options.sorting && JSON.stringify(options.sorting.state)!==JSON.stringify(seed.sorting)) options.sorting.onSortingChange(seed.sorting);
  if (options.pagination && options.pagination.state.pageIndex!==seed.page) options.pagination.onPaginationChange({pageIndex:seed.page,pageSize:20});
  return {};
}`
async function bundle(entry: string): Promise<Record<string, unknown>> {
  const result = await build({
    entryPoints: [path.join(root, entry)], bundle:true, write:false, format:'esm', platform:'node', jsx:'automatic',
    plugins:[{name:'component-boundaries',setup(builder){
      builder.onResolve({filter:/^file:\/\//},args=>({path:args.path,external:true}))
      builder.onResolve({filter:/^react$/}, args => args.importer.endsWith('/routes/b2b/orders/page.tsx')
        ? {path:'orders-state',namespace:'stub'}
        : {path:reactURL,external:true})
      builder.onResolve({filter:/^(react\/jsx-runtime|react-router-dom)$/}, args=>({path:pathToFileURL(require.resolve(args.path)).href,external:true}))
      builder.onResolve({filter:/^@medusajs\/(ui|admin-sdk)$/},args=>({path:args.path,namespace:'stub'}))
      builder.onResolve({filter:/commerce-space-provider/},()=>({path:'space',namespace:'stub'}))
      // Company selection is seeded above; the picker and its native combobox
      // are outside the export-link/table/query behavior under test.
      builder.onResolve({filter:/\/components\/resource-picker(?:\.tsx)?$/},()=>({path:'resource-picker',namespace:'stub'}))
      builder.onLoad({filter:/.*/,namespace:'stub'},args=>({contents:args.path==='@medusajs/ui' ? ui
        : args.path==='@medusajs/admin-sdk' ? 'export const defineRouteConfig=value=>value;'
        : args.path==='space' ? 'export const useCommerceSpace=()=>({space:globalThis.__exportSpace});'
        : args.path==='resource-picker' ? 'export const ResourcePicker=()=>null;'
        : `export * from ${JSON.stringify(reactURL)}; import {useState as nativeState} from ${JSON.stringify(reactURL)}; export const useState=initial=>nativeState(Array.isArray(initial)?globalThis.__exportCompanies:initial);`,loader:'js'}))
    }} satisfies Plugin],
  })
  const emitted = result.outputFiles[0]
  assert.ok(emitted, 'esbuild must emit the component fixture')
  const loaded: unknown = await import(`data:text/javascript;base64,${Buffer.from(emitted.text).toString('base64')}`)
  return moduleRecord(loaded)
}
const orderModule = await bundle('packages/core/src/admin/routes/b2b/orders/page.tsx')
const Orders = component<Record<string, never>>(orderModule.default)
const RemoteTable = component<RemoteTableProps>((await bundle('packages/core/src/admin/components/table.tsx')).RemoteTable)
const hookModule = await bundle('packages/dashboard/src/hooks/table/query/use-order-table-query.tsx')
const hook = hookModule.useOrderTableQuery
assert.ok(typeof hook === 'function', 'bundled module must export the order query hook')
const useOrderTableQuery = (options: { prefix?: string }): unknown => hook(options)
stop()
const state = (overrides: Partial<ExportRenderState> = {}): void => {
  globalThis.__exportRenderState={q:'Canvas & bag',filters:{status:['pending']},sorting:{id:'created_at',desc:true},page:3,...overrides}
  globalThis.__exportCompanies=[{id:'company & A',name:'Company A'}]
}
function render(element: React.ReactNode, url='/b2b/orders'): string {
  return renderToStaticMarkup(React.createElement(MemoryRouter,{initialEntries:[url]},element))
}
function exportHref(html: string): string {
  const href=html.match(/href="([^"]+)"[^>]*>Export<\/a>/)?.[1]
  assert.ok(href, 'Production Orders component must render the Export link')
  return href.replaceAll('&amp;','&')
}
function queryAt(url: string, space: CommerceSpace, prefix?: string): OrderQueryResult {
  globalThis.__exportSpace=space
  let result: OrderQueryResult | undefined
  const Probe=()=>{const value: unknown = useOrderTableQuery({prefix});result=orderQueryResult(value);return null}
  render(React.createElement(Probe),url)
  assert.ok(result, 'query probe must run during server rendering')
  return result
}
test('Orders Export link retains active table filters/company and excludes page bounds',()=>{
  state()
  const url=new URL(exportHref(render(React.createElement(Orders))),'https://admin.test')
  assert.equal(url.pathname,'/b2b/orders/export')
  assert.deepEqual(Object.fromEntries(url.searchParams),{q:'Canvas & bag',order:'-created_at',status:'pending',company_id:'company & A'})
  assert.equal(url.searchParams.has('limit'),false)
  assert.equal(url.searchParams.has('offset'),false)
  const {searchParams}=queryAt(url.pathname+url.search,'b2b')
  assert.equal(searchParams.q,'Canvas & bag')
  assert.equal(searchParams.company_id,'company & A')
  assert.deepEqual(searchParams.status,['pending'])
  assert.equal(searchParams.order,'-created_at')
})
test('RemoteTable still renders existing ReactNode actions',()=>{
  state()
  const html=render(React.createElement(RemoteTable,{path:'/admin/b2b/orders',collection:'orders',title:'Orders',columns:[],actions:React.createElement('a',{href:'/existing'},'Existing action')}))
  assert.match(html,/href="\/existing"/)
})
test('B2B export hook retains company/status, including prefixed table URLs',()=>{
  const {searchParams,raw}=queryAt('/b2b/orders/export?orders_company_id=company_A&orders_status=pending,completed&orders_q=Canvas&orders_order=created_at','b2b','orders')
  assert.equal(searchParams.company_id,'company_A')
  assert.deepEqual(searchParams.status,['pending','completed'])
  assert.equal(raw.company_id,'company_A')
  assert.equal(raw.status,'pending,completed')
})
test('B2C order query ignores Company/status parameters and keeps native filters',()=>{
  const {searchParams,raw}=queryAt('/orders/export?company_id=company_A&status=pending&q=Canvas&region_id=reg_A','b2c')
  assert.equal(Object.hasOwn(searchParams,'company_id'),false)
  assert.equal(Object.hasOwn(searchParams,'status'),false)
  assert.equal(Object.hasOwn(raw,'company_id'),false)
  assert.equal(Object.hasOwn(raw,'status'),false)
  assert.equal(searchParams.q,'Canvas')
  assert.deepEqual(searchParams.region_id,['reg_A'])
})
test('Orders sidebar label uses the surrounding B2B group context',()=>assert.equal(moduleRecord(orderModule.config).label,'Orders'))
