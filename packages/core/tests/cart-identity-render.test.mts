// Real Medusa UI SSR; resource data is synthetic, not an HTTP/browser receipt.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { build, stop } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
const require=createRequire(import.meta.url);
const { TooltipProvider } = require("@medusajs/ui") as typeof import("@medusajs/ui");
declare global { var __cartIdentity: Record<string, unknown>; }
const dir=fileURLToPath(new URL('../src/admin/components/',import.meta.url));
const result=await build({stdin:{contents:`export { CartsList } from ${JSON.stringify(dir+'carts-list.tsx')}; export { CartDetail } from ${JSON.stringify(dir+'cart-detail.tsx')};`,resolveDir:dir,loader:'tsx'},bundle:true,write:false,format:'esm',platform:'node',jsx:'automatic',plugins:[{name:'resource-boundary',setup(builder){
 builder.onResolve({filter:/^file:\/\//},args=>({path:args.path,external:true}));
 builder.onResolve({filter:/^(react(?:\/jsx-runtime)?|react-router-dom|@medusajs\/ui)$/},args=>({path:pathToFileURL(require.resolve(args.path)).href,external:true}));
 builder.onResolve({filter:/lib\/api$/},()=>({path:'api',namespace:'boundary'}));
 builder.onResolve({filter:/lib\/sales-portfolio$/},()=>({path:'portfolio',namespace:'boundary'}));
 builder.onLoad({filter:/.*/,namespace:'boundary'},args=>({loader:'js',contents:args.path==='portfolio'?`export const hasPortfolioList=()=>false; export const useSalesPortfolio=()=>({loading:false});export const salesPortfolioColumns=()=>[];export const SalesPortfolioFilter=()=>null;`:`export const api=async()=>({});export const query=()=>'';export const money=(v,c)=>String(v)+' '+String(c);export const date=v=>v||'—';export const useResource=path=>({data:path?.includes('/carts/')?{cart:globalThis.__cartIdentity}:{carts:[globalThis.__cartIdentity],count:1},refresh(){},loading:false});`}));
}}]});
const components=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64'));stop();
const fixture={id:'cart_private_identifier',company_id:'company_1',company:{id:'company_1',name:'Atelier Rivage'},customer:{id:'cus_1',first_name:'Alex',last_name:'Martin',email:'account@example.test'},email:'checkout@example.test',currency_code:'eur',total:120,items:[],purchase_state:{state:'open'}};
function render(component:string,cart:Record<string,unknown>=fixture){globalThis.__cartIdentity=cart;return renderToStaticMarkup(React.createElement(MemoryRouter,{},React.createElement(TooltipProvider,{children:React.createElement(components[component])})));}
const text=(html:string)=>html.replace(/<[^>]*>/g,'');
test('cart table leads with linked Company and named Contact with secondary email',()=>{
 const html=render('CartsList');const visible=text(html);
 assert.ok(visible.indexOf('Company')<visible.indexOf('Contact'));
 assert.match(html,/href="\/b2b\/companies\/company_1"[^>]*>Atelier Rivage/);
 assert.match(html,/href="\/b2b\/carts\/cart_private_identifier"[^>]*>Alex Martin/);
 assert.ok(visible.includes('checkout@example.test'));assert.ok(!visible.includes('cart_private_identifier'));
});
test('cart detail names Company and contact without exposing raw cart id as heading',()=>{
 const html=render('CartDetail');const visible=text(html);
 assert.ok(visible.includes('Atelier Rivage'));assert.ok(visible.includes('Alex Martin'));assert.ok(visible.includes('checkout@example.test'));
 assert.match(html,/href="\/b2b\/companies\/company_1"/);assert.ok(!visible.includes('cart_private_identifier'));
 assert.ok(visible.includes('Copy to draft'));assert.ok(visible.includes('Transfer to draft'));assert.ok(visible.includes('Items'));
});
test('anonymous carts use a readable contact fallback rather than a database identifier',()=>{
 const cart={...fixture,customer:null,email:null};
 for(const component of ['CartsList','CartDetail']){const visible=text(render(component,cart));assert.ok(visible.includes('fallback@example.test') || visible.includes('—'));assert.ok(!visible.includes('cart_private_identifier'));}
});
