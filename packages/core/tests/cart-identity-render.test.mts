// Real Medusa UI SSR; resource data is synthetic, not an HTTP/browser receipt.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { cartContact } from "../src/admin/lib/cart-contact.ts";
import { cartDetailTranslations } from "../src/admin/i18n/cart-detail-translations.ts";
import { orderTranslations } from "../src/admin/i18n/order-translations.ts";
import { build, stop } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
const require=createRequire(import.meta.url);
const { TooltipProvider } = require("@medusajs/ui") as typeof import("@medusajs/ui");
declare global { var __cartIdentity: Record<string, unknown>; var __cartContactPermissions: string[]; }
const dir=fileURLToPath(new URL('../src/admin/components/',import.meta.url));
const result=await build({stdin:{contents:`export { CartsList } from ${JSON.stringify(dir+'carts-list.tsx')}; export { CartDetail, CartActivity, cartActivityKey } from ${JSON.stringify(dir+'cart-detail.tsx')};`,resolveDir:dir,loader:'tsx'},bundle:true,write:false,format:'esm',platform:'node',jsx:'automatic',plugins:[{name:'resource-boundary',setup(builder){
 builder.onResolve({filter:/^react-i18next$/},()=>({path:'labels',namespace:'labels'}));
 builder.onLoad({filter:/.*/,namespace:'labels'},()=>({loader:'js',contents:`const labels=${JSON.stringify({'fields.company':'Company','fields.products':'Products','actions.retry':'Retry','actions.cancel':'Cancel',...Object.fromEntries(Object.entries(orderTranslations.en).map(([key,value])=>['b2b.orders.'+key,value])),...Object.fromEntries(Object.entries(cartDetailTranslations.en).map(([key,value])=>['b2b.cartDetail.'+key,value])),'b2b.orders.contact':'Contact'})};export const getI18n=()=>undefined;export const useTranslation=()=>({t:key=>labels[key]||key});`}));
 // Resolve the exact native component rather than importing the whole browser barrel in SSR.
 builder.onResolve({filter:/^@medusajs\/dashboard\/components$/},()=>({path:fileURLToPath(new URL('../../dashboard/src/components/common/action-menu/action-menu.tsx',import.meta.url))}));
 builder.onResolve({filter:/^@medusajs\/dashboard\/hooks$/},()=>({path:'guards',namespace:'guards'}));
 builder.onLoad({filter:/.*/,namespace:'guards'},()=>({loader:'js',contents:'export const PermissionGuard=({children,permission,permissions,requireAll})=>{const granted=globalThis.__cartContactPermissions;return (permission?granted.includes(permission):requireAll?permissions.every(p=>granted.includes(p)):permissions.some(p=>granted.includes(p)))?children:null};export const usePermissions=()=>({hasPermission:p=>globalThis.__cartContactPermissions.includes(p)});'}));
 builder.onResolve({filter:/^file:\/\//},args=>({path:args.path,external:true}));
 builder.onResolve({filter:/^(react(?:\/jsx-runtime)?|react-router-dom|@medusajs\/ui|@medusajs\/icons)$/},args=>({path:pathToFileURL(require.resolve(args.path)).href,external:true}));
 builder.onResolve({filter:/commerce\/cart-activity-section$/},()=>({path:"activity",namespace:"cart-activity"}));
 builder.onLoad({filter:/.*/,namespace:"cart-activity"},()=>({loader:"js",contents:`import React from ${JSON.stringify(pathToFileURL(require.resolve("react")).href)};export const CartActivitySection=({activities,children})=>React.createElement("section",null,activities.map(x=>React.createElement("article",{key:x.id},x.title,x.children)),children);`}));
 builder.onResolve({filter:/commerce\/cart-items-section$/},()=>({path:'items',namespace:'cart-ui'}));
 builder.onResolve({filter:/commerce\/use-order-company-filter$/},()=>({path:'filter',namespace:'cart-ui'}));
 builder.onResolve({filter:/^(?:\.\/table|.*components\/table)$/},()=>({path:'table',namespace:'cart-ui'}));
 builder.onLoad({filter:/.*/,namespace:'cart-ui'},args=>({loader:'js',contents:args.path==='filter'?'export const useOrderCompanyFilter=()=>undefined;':`import React from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};`+(args.path==='items'?"export const CartItemsSection=()=>React.createElement('div',null,'Items');":"export const RemoteTable=({columns})=>React.createElement('table',null,React.createElement('thead',null,React.createElement('tr',null,columns.map((column,i)=>React.createElement('th',{key:i},typeof column.header==='string'?column.header:'')))),React.createElement('tbody',null,React.createElement('tr',null,columns.map((column,i)=>React.createElement('td',{key:i},column.cell?React.createElement(column.cell,{row:{original:globalThis.__cartIdentity},getValue:()=>globalThis.__cartIdentity[column.accessorKey]}):'')))));")}));
 builder.onResolve({filter:/lib\/api$/},()=>({path:'api',namespace:'boundary'}));
 builder.onResolve({filter:/lib\/sales-portfolio$/},()=>({path:'portfolio',namespace:'boundary'}));
 builder.onLoad({filter:/.*/,namespace:'boundary'},args=>({loader:'js',contents:args.path==='portfolio'?`export const hasPortfolioList=()=>false; export const useSalesPortfolio=()=>({loading:false});export const salesPortfolioColumns=()=>[];export const SalesPortfolioFilter=()=>null;`:`export const api=async()=>({});export const query=()=>'';export const money=(v,c)=>String(v)+' '+String(c);export const date=v=>v||'—';export const useResource=path=>({data:path?.includes('/activity?')?{activity:globalThis.__cartIdentity.action_events||[],count:globalThis.__cartIdentity.action_count??(globalThis.__cartIdentity.action_events||[]).length,limit:20,offset:0}:path?.includes('/carts/')?{cart:globalThis.__cartIdentity}:{carts:[globalThis.__cartIdentity],count:1},refresh(){},loading:false});`}));
}}]});
const components=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64'));stop();
const fixture={id:'cart_private_identifier',company_id:'company_1',company:{id:'company_1',name:'Atelier Rivage'},customer:{id:'cus_1',first_name:'Alex',last_name:'Martin',email:'account@example.test'},email:'checkout@example.test',buyer:{id:'cus_1',first_name:'Alex',last_name:'Martin',email:'account@example.test'},creator:null,created_at:'2026-12-11T12:00:00Z',last_activity_at:'2026-12-11T13:00:00Z',activity:[],currency_code:'eur',total:120,items:[],purchase_state:{state:'open'}};
function render(component:string,cart:Record<string,unknown>=fixture,permissions=["customer:read","b2b_company:read","b2b_company:update","order:create"]){globalThis.__cartContactPermissions=permissions;globalThis.__cartIdentity=cart;return renderToStaticMarkup(React.createElement(MemoryRouter,{},React.createElement(TooltipProvider,{children:React.createElement(components[component],component==='CartDetail'?{cart}:undefined)})));}
const text=(html:string)=>html.replace(/<[^>]*>/g,'');
test('cart table leads with linked Company and Buyer name without email',()=>{
 const html=render('CartsList');const visible=text(html);
 assert.ok(visible.indexOf('Company')<visible.indexOf('Buyer'));
 assert.doesNotMatch(html,/href="\/b2b\/companies\//);
 assert.ok(visible.includes("Atelier Rivage"));
 assert.ok(visible.includes("Alex Martin"));
 assert.ok(!visible.includes('checkout@example.test'));assert.ok(!visible.includes('cart_private_identifier'));
});
test('cart detail names Company and contact without exposing raw cart id as heading',()=>{
 const html=render('CartDetail');const visible=text(html);
 assert.ok(visible.includes('Atelier Rivage'));assert.ok(visible.includes('Alex Martin'));assert.ok(visible.includes('checkout@example.test'));
 assert.match(html,/href="\/b2b\/companies\/company_1"/);assert.ok(!visible.includes('cart_private_identifier'));
 assert.ok(!visible.includes('Copy to draft'));assert.ok(!visible.includes('Transfer to draft'));assert.ok(visible.includes('Items'));
});
test('anonymous carts use a readable contact fallback rather than a database identifier',()=>{
 const cart={...fixture,customer:null,buyer:null,creator:null,email:null};
 for(const component of ['CartsList','CartDetail']){const visible=text(render(component,cart));assert.ok(visible.includes(component==='CartDetail'?'Buyer unavailable':'—'));assert.ok(!visible.includes('cart_private_identifier'));}
});

test('email-only contacts have one readable email, never Unknown contact or a duplicated secondary email',()=>{
 const cart={...fixture,customer:null,buyer:null,creator:null,email:'email-only@example.test'};
 assert.deepEqual(cartContact(cart),{name:'email-only@example.test',email:'email-only@example.test'});
 assert.deepEqual(cartContact({...cart,email:null}),{name:'—',email:null});
 assert.ok(!text(render('CartsList',cart)).includes('email-only@example.test'));
 assert.equal(text(render('CartDetail',cart)).split('email-only@example.test').length-1,1);
});

test('Linked Buyer and checkout contact require Customer read while draft actions stay absent',()=>{
 for(const component of ['CartsList','CartDetail']){
  const visible=text(render(component,fixture,['b2b_company:read','order:create']))
  assert.ok(visible.includes('Atelier Rivage'));assert.ok(!visible.includes('Alex Martin'));assert.ok(!visible.includes('checkout@example.test'))
  if(component==='CartDetail'){assert.ok(!visible.includes('Copy to draft'));assert.ok(!visible.includes('Transfer to draft'))}
 }
})

test('detail uses the native two-column layout and timestamps without labeling a validation workflow',()=>{
 const html=render('CartDetail');const visible=text(html);
 assert.ok(html.includes('xl:grid-cols-[minmax(0,1fr)_440px]'));
 assert.ok(visible.includes('Buyer'));assert.ok(!visible.includes('Created by'));assert.ok(visible.includes('Last recorded activity'));
 assert.ok(!visible.includes('Approved'));assert.ok(!visible.includes('Awaiting validation'));
});
test('a generic Cart update never attributes the edit to its original creator',()=>{
 globalThis.__cartContactPermissions=['customer:read'];
 const html=renderToStaticMarkup(React.createElement(components.CartActivity,{cart:{...fixture,activity:[{kind:'updated',at:'2026-12-11T13:00:00Z'}]}}));
 assert.ok(html.includes('Cart updated'));assert.ok(!html.includes('Alex Martin'));
});

test('an Admin-origin cart displays the linked Buyer without claiming that Buyer created it',()=>{
 const html=render('CartDetail',{...fixture,creator:null,activity:[{kind:'created',at:'2026-12-11T12:00:00Z'}]});
 assert.ok(text(html).includes('Buyer'));assert.ok(text(html).includes('Alex Martin'));
 assert.ok(!text(html).includes('Created by'));
 globalThis.__cartContactPermissions=['customer:read'];
 const activity=renderToStaticMarkup(React.createElement(components.CartActivity,{cart:{...fixture,creator:null,activity:[{kind:'created',at:'2026-12-11T12:00:00Z'}]}}));
 assert.ok(activity.includes('Cart created'));assert.ok(!activity.includes('Alex Martin'));
});

test('Cart Products counts product lines, independently from their quantities',()=>{
 const html=render('CartsList',{...fixture,items:[{id:'one',quantity:1},{id:'two',quantity:2},{id:'three',quantity:3}]});
 assert.ok(text(html).includes('References'));
 assert.match(html,/<td>3<\/td>/);
 assert.doesNotMatch(html,/href="\/b2b\/companies\//);
});
 test('Cart recorded actions display actual actor names with native black identity and historical actions explicitly unknown',()=>{
 const cart={...fixture,action_events:[{id:'action',kind:'items_added',at:'2026-12-11T14:00:00Z',recorded:true,actor:{id:'colleague',type:'customer',first_name:'Other',last_name:'Colleague'}}],activity:[{kind:'created',at:'2026-12-11T12:00:00Z'}]};
 const html=render('CartDetail',cart);assert.ok(text(html).includes('Other Colleague'));assert.ok(text(html).includes('Actor not recorded'));assert.ok(html.includes('href="/b2b/buyers/colleague"'));assert.ok(!html.includes('text-ui-fg-interactive'));
 });

test('refresh changes activity identity after payment mutation even when Cart updated_at is unchanged',()=>{
 const cart={...fixture,updated_at:'2026-12-11T12:00:00Z',last_activity_at:'2026-12-11T13:00:00Z'};
 const refreshed={...cart,last_activity_at:'2026-12-11T14:00:00Z'};
 assert.equal(cart.updated_at,refreshed.updated_at);
 assert.notEqual(components.cartActivityKey(cart),components.cartActivityKey(refreshed));
 assert.equal(components.cartActivityKey(refreshed),components.cartActivityKey({...refreshed}));
});

test('Cart does not call an author unknown while the recorded creation remains on a later page',()=>{
 const cart={...fixture,action_count:21,action_events:Array.from({length:20},(_,i)=>({id:`action-${i}`,kind:'item_updated',at:'2026-12-11T14:00:00Z',recorded:true,actor:{id:'colleague',type:'customer',first_name:'Other',last_name:'Colleague'}})),activity:[{kind:'created',at:'2026-12-11T12:00:00Z'}]};
 const html=render('CartDetail',cart);
 assert.ok(text(html).includes('Other Colleague'));
 assert.ok(!text(html).includes('Actor not recorded'));
 assert.ok(!text(html).includes('Cart created'));
});

test("list and detail show the same status on active, inactive and transferred carts", () => {
  for (const [label, state, last_activity_at] of [
    ["Active", "open", new Date().toISOString()],
    ["Abandoned", "open", "2020-01-01T10:00:00Z"],
    ["Transferred", "transferred", "2020-01-01T10:00:00Z"],
  ]) {
    const cart = { ...fixture, purchase_state: { state }, last_activity_at };
    for (const component of ["CartsList", "CartDetail"]) {
      assert.ok(text(render(component, cart)).includes(label), component + " " + label);
    }
  }
});
