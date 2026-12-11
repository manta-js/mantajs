// Real Medusa UI SSR; resource data is synthetic, not an HTTP/browser receipt.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { cartContact } from "../src/admin/lib/cart-contact.ts";
import { orderTranslations } from "../src/admin/i18n/order-translations.ts";
import { build, stop } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
const require=createRequire(import.meta.url);
const { TooltipProvider } = require("@medusajs/ui") as typeof import("@medusajs/ui");
declare global { var __cartIdentity: Record<string, unknown>; var __cartContactPermissions: string[]; }
const dir=fileURLToPath(new URL('../src/admin/components/',import.meta.url));
const result=await build({stdin:{contents:`export { CartsList } from ${JSON.stringify(dir+'carts-list.tsx')}; export { CartDetail } from ${JSON.stringify(dir+'cart-detail.tsx')};`,resolveDir:dir,loader:'tsx'},bundle:true,write:false,format:'esm',platform:'node',jsx:'automatic',plugins:[{name:'resource-boundary',setup(builder){
 builder.onResolve({filter:/^react-i18next$/},()=>({path:'labels',namespace:'labels'}));
 builder.onLoad({filter:/.*/,namespace:'labels'},()=>({loader:'js',contents:`const labels=${JSON.stringify({'fields.company':'Company','actions.retry':'Retry','actions.cancel':'Cancel',...Object.fromEntries(Object.entries(orderTranslations.en).map(([key,value])=>['b2b.orders.'+key,value])),'b2b.orders.contact':'Contact'})};export const getI18n=()=>undefined;export const useTranslation=()=>({t:key=>labels[key]||key});`}));
 builder.onResolve({filter:/^@medusajs\/dashboard\/hooks$/},()=>({path:'guards',namespace:'guards'}));
 builder.onLoad({filter:/.*/,namespace:'guards'},()=>({loader:'js',contents:'export const PermissionGuard=({children,permission,permissions,requireAll})=>{const granted=globalThis.__cartContactPermissions;return (permission?granted.includes(permission):requireAll?permissions.every(p=>granted.includes(p)):permissions.some(p=>granted.includes(p)))?children:null};export const usePermissions=()=>({hasPermission:p=>globalThis.__cartContactPermissions.includes(p)});'}));
 builder.onResolve({filter:/^file:\/\//},args=>({path:args.path,external:true}));
 builder.onResolve({filter:/^(react(?:\/jsx-runtime)?|react-router-dom|@medusajs\/ui)$/},args=>({path:pathToFileURL(require.resolve(args.path)).href,external:true}));
 builder.onResolve({filter:/lib\/api$/},()=>({path:'api',namespace:'boundary'}));
 builder.onResolve({filter:/lib\/sales-portfolio$/},()=>({path:'portfolio',namespace:'boundary'}));
 builder.onLoad({filter:/.*/,namespace:'boundary'},args=>({loader:'js',contents:args.path==='portfolio'?`export const hasPortfolioList=()=>false; export const useSalesPortfolio=()=>({loading:false});export const salesPortfolioColumns=()=>[];export const SalesPortfolioFilter=()=>null;`:`export const api=async()=>({});export const query=()=>'';export const money=(v,c)=>String(v)+' '+String(c);export const date=v=>v||'—';export const useResource=path=>({data:path?.includes('/carts/')?{cart:globalThis.__cartIdentity}:{carts:[globalThis.__cartIdentity],count:1},refresh(){},loading:false});`}));
}}]});
const components=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64'));stop();
const fixture={id:'cart_private_identifier',company_id:'company_1',company:{id:'company_1',name:'Atelier Rivage'},customer:{id:'cus_1',first_name:'Alex',last_name:'Martin',email:'account@example.test'},email:'checkout@example.test',currency_code:'eur',total:120,items:[],purchase_state:{state:'open'}};
function render(component:string,cart:Record<string,unknown>=fixture,permissions=["customer:read","b2b_company:read","b2b_company:update","order:create"]){globalThis.__cartContactPermissions=permissions;globalThis.__cartIdentity=cart;return renderToStaticMarkup(React.createElement(MemoryRouter,{},React.createElement(TooltipProvider,{children:React.createElement(components[component])})));}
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
 for(const component of ['CartsList','CartDetail']){const visible=text(render(component,cart));assert.ok(visible.includes('—'));assert.ok(!visible.includes('cart_private_identifier'));}
});

test('email-only contacts have one readable email, never Unknown contact or a duplicated secondary email',()=>{
 const cart={...fixture,customer:null,email:'email-only@example.test'};
 assert.deepEqual(cartContact(cart),{name:'email-only@example.test',email:'email-only@example.test'});
 assert.deepEqual(cartContact({...cart,email:null}),{name:'—',email:null});
 for(const component of ['CartsList','CartDetail']){const visible=text(render(component,cart));assert.equal(visible.split('email-only@example.test').length-1,1);assert.ok(!visible.includes('Unknown contact'));}
});

test('Cart contact presentation requires Customer read and copy/transfer require both backend policies',()=>{
 for(const component of ['CartsList','CartDetail']){
  const visible=text(render(component,fixture,['b2b_company:read','order:create']))
  assert.ok(visible.includes('Atelier Rivage'));assert.ok(!visible.includes('Alex Martin'));assert.ok(!visible.includes('checkout@example.test'))
  if(component==='CartDetail'){assert.ok(!visible.includes('Copy to draft'));assert.ok(!visible.includes('Transfer to draft'))}
 }
})
