// Component SSR regression, not a merchant browser journey. Render the actual
// list, both actual table variants, actual LayoutComposer/entries and actual
// router Outlet. Data, permissions, table internals and editing providers are
// boundaries; the nested route probe counts mounts without relying on CSS.
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import test from 'node:test'
import { build, stop } from 'esbuild'
import ts from 'typescript'
import { record, callable } from "./helpers.mts"
import type { ComponentType } from "react"
declare global { var __outletConfigurable: boolean }
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
const require=createRequire(import.meta.url)
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src')
const url=(name: string)=>pathToFileURL(require.resolve(name)).href
const lists=[
 ['products/product-list/product-list.tsx','ProductList'],
 ['promotions/promotion-list/promotions-list.tsx','PromotionsList'],
 ['customers/customer-list/customer-list.tsx','CustomersList'],
 ['collections/collection-list/collection-list.tsx','CollectionList'],
 ['customer-groups/customer-group-list/customer-group-list.tsx','CustomerGroupsList'],
 ['price-lists/price-list-list/price-list-list.tsx','PriceListList'],
 ['product-options/product-option-list/product-option-list.tsx','ProductOptionList'],
 ['regions/region-list/region-list.tsx','RegionList'],
 ['users/user-list/user-list.tsx','UserList'],
 ['api-key-management/api-key-management-list/api-key-management-list.tsx','ApiKeyManagementList'],
 ['orders/order-list/order-list.tsx','OrderList'],
]
const shared=`import React from ${JSON.stringify(url('react'))};
const Box=({children}={})=>React.createElement('div',null,children);
const Compound=new Proxy(Box,{get:()=>Box});
const noop=()=>null;
const columns=new Proxy(()=>({}),{get:()=>()=>({})});
function boundary(name){
 if(name==='CORE_LAYOUT_IDS')return {SINGLE_COLUMN:'single'};
 if(name==='useFeatureFlag')return ()=>globalThis.__outletConfigurable;
 if(name==='useTranslation')return ()=>({t:key=>key,i18n:{language:'en'}});
 if(name==='useCommerceSpace')return ()=>({space:'b2c'});
 if(name==='useExtension')return ()=>({getWidgetsForSections:()=>({}),getLayout:()=>({sections:[{id:'main'}],Component:({sections})=>React.createElement(React.Fragment,null,...Object.values(sections))})});
 if(name==='useLayoutPreference')return ()=>({personalPreference:{widgets:{}},defaultPreference:{widgets:{}},activeScope:'personal'});
 if(name==='useLayoutCustomizerActiveEditor')return ()=>({activeEditor:null,setActiveEditor:noop});
 if(name==='useLayoutEditRequest')return ()=>({editRequest:null,requestEdit:noop});
 if(name==='useLayoutDnd')return ()=>({});
 if(name==='useLayoutCustomizerTriggerHost')return ()=>null;
 if(name==='DataTable')return Compound;
 if(name==='createColumnHelper'||name==='createDataTableColumnHelper')return ()=>columns;
 if(name==='useDataTable')return ()=>({table:{}});
 if(/TableQuery$/.test(name))return ()=>({searchParams:{},raw:{}});
 if(/^use.*(Columns|Filters)$/.test(name))return ()=>[];
 if(/^use.*Permissions$/.test(name))return ()=>({canCreate:true,canUpdate:true,canRead:true});
 if(/^use/.test(name))return ()=>({products:[],promotions:[],orders:[],customers:[],collections:[],customer_groups:[],price_lists:[],product_options:[],regions:[],users:[],api_keys:[],count:0});
 return Box;
}
`
async function load(file: string): Promise<unknown>{
 const entry=path.join(root,'routes',file)
 const stubs=new Map<string, string[]>()
 const output=await build({entryPoints:[entry],write:false,bundle:true,platform:'node',format:'esm',jsx:'automatic',logLevel:'silent',plugins:[{name:'list-boundaries',setup(b){
  b.onResolve({filter:/.*/},args=>{
   if(args.kind==='entry-point')return
   if(args.path.startsWith('file:'))return {path:args.path,external:true}
   if(['react','react/jsx-runtime','react-dom'].includes(args.path))return {path:url(args.path),external:true}
   if(args.path==='react-router-dom')return {path:'router',namespace:'boundary'}
   let resolved=path.resolve(path.dirname(args.importer),args.path)
   if(args.path.startsWith('.')){
    resolved=[resolved,resolved+'.tsx',resolved+'.ts',path.join(resolved,'index.tsx'),path.join(resolved,'index.ts')].find(p=>existsSync(p)&&/\.[tj]sx?$/.test(p))||resolved
    if(resolved.startsWith(path.join(root,'components/layout-composer'))&&/\/(index|layout-composer|entries|entry)\.[tj]sx?$/.test(resolved))return {path:resolved}
    if(resolved.includes('/routes/')&&(/\/[^/]*list\.tsx$/.test(resolved)||/\/components\/[^/]*list-table\/(?:configurable-)?[^/]*list-table\.tsx$/.test(resolved)||/\/components\/[^/]*list-table\/index\.tsx?$/.test(resolved)))return {path:resolved}
   }
   const names=new Set<string>()
   const source=ts.createSourceFile(args.importer,readFileSync(args.importer,'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX)
   for(const node of source.statements){
    if(!ts.isImportDeclaration(node)||!ts.isStringLiteral(node.moduleSpecifier)||node.moduleSpecifier.text!==args.path||node.importClause?.isTypeOnly)continue
    const clause=node.importClause
    if(clause?.name)names.add('default')
    for(const n of clause?.namedBindings && ts.isNamedImports(clause.namedBindings) ? clause.namedBindings.elements : [])if(!n.isTypeOnly)names.add(n.propertyName?.text||n.name.text)
   }
   const id=args.importer+':'+args.path
   stubs.set(id,[...names]);return {path:id,namespace:'boundary'}
  })
  b.onLoad({filter:/.*/,namespace:'boundary'},args=>({loader:'js',contents:args.path==='router'?`export * from ${JSON.stringify(url('react-router-dom'))};export const useLoaderData=()=>({});`:shared+(stubs.get(args.path)||[]).map(name=>name==='default'?'export default Box;':`export const ${name}=boundary(${JSON.stringify(name)});`).join('\n')}))
 }}]})
 return import('data:text/javascript;base64,'+Buffer.from(output.outputFiles[0].text).toString('base64'))
}
for(const [file,name] of lists){
 const module=record(await load(file))
 const exported = module[name]
 callable(exported)
 const List = exported as ComponentType
 assert.equal(typeof module[name],'function',`${name} production export`)
 for(const configurable of [false,true])test(`${name} ${configurable?'configurable':'standard'} mounts nested route exactly once`,()=>{
  globalThis.__outletConfigurable=configurable
  const html=renderToStaticMarkup(React.createElement(MemoryRouter,{initialEntries:['/list/create']},React.createElement(Routes,null,React.createElement(Route,{path:'/list',element:React.createElement(List)},React.createElement(Route,{path:'create',element:React.createElement('span',{'data-route-child':'create'},'Child route')})))))
  assert.equal((html.match(/data-route-child="create"/g)||[]).length,1,'one route child; duplicate dialogs hide each other through Radix hideOthers')
 })
}
stop()
