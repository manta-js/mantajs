import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
declare global { var __buyerCompanyRead: boolean; var __buyerCompanyUnavailable: string; }
import { build, stop } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
const require=createRequire(import.meta.url);
const {TooltipProvider}=require('@medusajs/ui') as typeof import('@medusajs/ui');
const columns=fileURLToPath(new URL('../../dashboard/src/hooks/table/columns/use-customer-table-columns.tsx',import.meta.url));
const identity=fileURLToPath(new URL('../src/admin/commerce/buyer-company-identity.tsx',import.meta.url));
const result=await build({stdin:{contents:`import React from "react"; import {useCustomerTableColumns} from ${JSON.stringify(columns)}; export {BuyerCompaniesCell,BuyerCompaniesSection} from ${JSON.stringify(identity)}; export function NativeColumns({customer}) { const columns=useCustomerTableColumns();return <table><thead><tr>{columns.map((column,i)=><th key={i}>{column.header?.({})}</th>)}</tr></thead><tbody><tr>{columns.map((column,i)=><td key={i}>{column.cell?.({getValue:()=>customer[column.accessorKey],row:{original:customer}})}</td>)}</tr></tbody></table>; }`,loader:'tsx',resolveDir:fileURLToPath(new URL('.',import.meta.url))},bundle:true,write:false,platform:'node',format:'esm',jsx:'automatic',plugins:[{name:'native-render-boundary',setup(builder){
 builder.onResolve({filter:/^file:\/\//},args=>({path:args.path,external:true}));
 builder.onResolve({filter:/^(react(?:\/jsx-runtime)?|react-router-dom|@medusajs\/ui)$/},args=>({path:pathToFileURL(require.resolve(args.path)).href,external:true}));
 builder.onResolve({filter:/^@medusajs\/dashboard\/hooks$/},()=>({path:'permissions',namespace:'permissions'}));
 builder.onLoad({filter:/.*/,namespace:'permissions'},()=>({loader:'js',contents:'export const usePermissions=()=>({hasPermission:()=>globalThis.__buyerCompanyRead});'}));
 builder.onResolve({filter:/^react-i18next$/},()=>({path:'translation',namespace:'boundary'}));
 builder.onLoad({filter:/.*/,namespace:'boundary'},()=>({loader:'js',contents:`const labels={"b2b.buyers.companiesTitle":"Companies","b2b.buyers.companies":"Company","b2b.buyers.access":"Access","b2b.buyers.active":"Active","b2b.buyers.inactive":"Inactive","b2b.buyers.revokedAccess":"Revoked","b2b.buyers.pendingAccess":"Not granted","b2b.buyers.not_invited":"Not invited","b2b.buyers.noMemberships":"No company memberships.","fields.email":"Email","fields.name":"Name","fields.account":"Account","fields.createdAt":"Created","customers.fields.registered":"Registered","customers.fields.guest":"Unregistered"};export const getI18n=()=>undefined;export const useTranslation=()=>({t:key=>key==="b2b.buyers.companyUnavailable"?globalThis.__buyerCompanyUnavailable:labels[key]||key,i18n:{language:"en"}});`}));
}}]});
const components=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64'));stop();
const companies=[{buyer_id:'one',company_id:'company/a',name:'First Company',status:'active',active:true},{buyer_id:'two',company_id:'two',name:'Second Company',status:'active',active:true},{buyer_id:'old',company_id:'old',name:'Inactive company',status:'active',active:false}];
function render(component:string,customer:Record<string,unknown>,canReadCompanies=true,unavailable="Company unavailable"){globalThis.__buyerCompanyRead=canReadCompanies;globalThis.__buyerCompanyUnavailable=unavailable;return renderToStaticMarkup(React.createElement(MemoryRouter,{},React.createElement(TooltipProvider,{children:React.createElement(components[component],{customer})})));}
test('native Customer columns render Email, Name and native account state without invitation inference',()=>{
 for(const [has_account,status] of [[true,'Registered'],[false,'Unregistered']] as const){
  const html=render('NativeColumns',{id:'customer',email:'buyer@example.test',first_name:'Alex',last_name:'Martin',has_account,invitation_status:'pending'});
  assert.ok(html.indexOf('Email')<html.indexOf('Name'));assert.ok(html.indexOf('Name')<html.indexOf('Account'));
  assert.ok(html.includes('buyer@example.test'));assert.ok(html.includes('Alex Martin'));assert.ok(html.includes(status));assert.ok(!html.includes('pending'));
 }
});
test('Company directory context is plain Company text plus count and preserves Buyer row navigation',()=>{
 const html=render('BuyerCompaniesCell',{id:'customer',b2b_companies:companies});
 assert.ok(html.includes('First Company'));assert.ok(!html.includes('href="/b2b/companies/'));assert.ok(html.includes('+1'));
 assert.ok(!html.includes('Second Company'));assert.ok(!html.includes('Inactive company'));assert.ok(!html.includes('(Inactive)'));
});
test('Buyer Company detail is a native table with access status independent of names',()=>{
 const html=render('BuyerCompaniesSection',{id:'customer',b2b_companies:companies});
 assert.ok(html.includes('<table'));assert.ok(html.includes('Second Company'));assert.ok(html.includes('Inactive company'));
 assert.ok(html.includes('Active'));assert.ok(html.includes('Revoked'));assert.ok(!html.includes('(Inactive)'));
 assert.ok(render('BuyerCompaniesSection',{id:'customer'}).includes('No company memberships.'));
});

test('Buyer Company identity stays readable without granting Company navigation',()=>{
 for(const component of ['BuyerCompaniesCell','BuyerCompaniesSection']) {
  const html=render(component,{id:'customer',b2b_companies:companies},false);
  assert.ok(html.includes('First Company')); assert.ok(!html.includes('href="/b2b/companies/'));
 }
});

test('missing Company identity uses translated fallback without a dead or unauthorized Company link',()=>{
 for(const component of ['BuyerCompaniesCell','BuyerCompaniesSection']) {
  const missing={id:'customer',b2b_companies:[{buyer_id:'one',company_id:'missing_private_id',name:'Company unavailable',available:false,status:'active',active:true}]};
  for(const allow of [true,false]) {
   const html=render(component,missing,allow,'Entreprise indisponible');
   assert.ok(html.includes('Entreprise indisponible'));
   assert.ok(!html.includes('Company unavailable'));
   assert.ok(!html.includes('missing_private_id'));
   assert.ok(!html.includes('href="/b2b/companies/'));
  }
  const real={id:'customer',b2b_companies:[{buyer_id:'one',company_id:'real_company',name:'Company unavailable',available:true,status:'active',active:true}]};
  const html=render(component,real,true,'Entreprise indisponible');
  assert.ok(html.includes('Company unavailable'));
  assert.ok(!html.includes('Entreprise indisponible'));
 }
});


test('Invitation history without a membership never appears as a Company relationship',()=>{
 const customer={id:'customer',b2b_companies:[{buyer_id:null,company_id:'not_joined',name:'Invitation only company',active:false,status:'active',invitation_status:'accepted',delivery_status:'not_sent'}]};
 for(const component of ['BuyerCompaniesCell','BuyerCompaniesSection']){const html=render(component,customer);assert.ok(!html.includes('Invitation only company'));assert.ok(!html.includes('Not sent'));}
});
