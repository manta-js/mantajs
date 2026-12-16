import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import ts from 'typescript'
import express from 'express'
import {createContainer,asValue} from '@medusajs/framework/awilix'
import {registerBankTransferAccess} from '../src/lib/bank-transfer-registration.ts'
const require=createRequire(import.meta.url)
const http=require('@medusajs/framework/http')
function load(relative,overrides={}) {
 const module={exports:{}};const code=ts.transpileModule(readFileSync(new URL(relative,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
 new Function('require','exports','module',code)(name=>name in overrides?overrides[name]:require(name),module.exports,module);return module.exports
}
function boundary() {
 let creates=0
 const bridge=load('../src/api/middlewares/bank-transfer-access.ts',{
  '../../lib/bank-transfer-registration':{registerBankTransferAccess},
  '../../lib/bank-transfer-access':{createBankTransferAccess:scope=>{creates++;return {merchantSubmissionFilter:()=>({companyOrder:true}),scope}}},
 })
 const config=load('../src/api/middlewares.ts',{
  '@medusajs/framework/http':http,
  '../lib/application-middlewares':{applicationMiddlewareRoutes:()=>[]},
  './middlewares/commerce-policy':{enforceCommercePolicy:()=>{throw new Error('Store policy must never run for Admin')}},
  './middlewares/cart-line-item-intents':{guardCartLineItemIntentRunner:()=>{}},
  './middlewares/bank-transfer-access':bridge,
  './middlewares/document-commerce-access':{registerDocumentCommerceBridge:()=>{}},
 }).default
 return {route:config.routes.find(row=>row.matcher==='/admin/bank-transfers'),routes:config.routes.filter(row=>['/admin/bank-transfers','/admin/b2b/bank-transfers'].includes(row.matcher)),creates:()=>creates}
}
function scope(keys=['b2b_core','bank_transfer']){const c=createContainer();for(const key of keys)c.register(key,asValue({}));return c}
test('native middleware mounts both merchant Bank scopes before reads and actions',()=>{
 const {route,routes}=boundary();assert.equal(routes.length,2);assert.ok(route,'Admin string-prefix middleware is missing');assert.equal(typeof route.matcher,'string');assert.deepEqual(route.methods,['GET','HEAD','POST']);assert.equal(route.middlewares.length,1)
})
test('actual Express Admin prefix reaches the Bank handler with a request-scoped host bridge and no Store policy',async()=>{
 const b=boundary();assert.ok(b.route,'Admin prefix missing');const app=express();let authorized=0;const scopes=[]
 app.use((req,_res,next)=>{req.scope=scope();scopes.push(req.scope);req.auth_context={actor_type:'user',actor_id:'merchant'};next()})
 for(const route of b.routes) app.use(route.matcher,(req,res,next)=>{if(!route.methods.includes(req.method))return next();return route.middlewares[0](req,res,next)})
 // The native Bank authorization/handler boundary remains after registration.
 app.use(['/admin/bank-transfers','/admin/b2b/bank-transfers'],(req,res)=>{authorized++;const adapter=req.scope.resolve('bankTransferAccess');assert.equal(adapter.scope,req.scope);res.json({registered:true,filter:adapter.merchantSubmissionFilter()})})
 const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))})
 try{const base=`http://127.0.0.1:${server.address().port}`;for(const path of ['/admin/bank-transfers','/admin/bank-transfers/orders/order_1','/admin/bank-transfers/orders/order_1/proof/proof_1/download','/admin/b2b/bank-transfers','/admin/b2b/bank-transfers/orders/order_1']){const response=await fetch(base+path);assert.equal(response.status,200);assert.deepEqual(await response.json(),{registered:true,filter:{companyOrder:true}})}assert.equal(authorized,5);assert.equal(b.creates(),5);assert.notEqual(scopes[0],scopes[1])}finally{await new Promise(resolve=>server.close(resolve))}
})
test('Admin registration stays idempotent and does not manufacture absent Core/Bank integrations',()=>{
 const b=boundary();assert.ok(b.route)
 for(const keys of [[],['b2b_core'],['bank_transfer']]){const c=scope(keys);let next=0;b.route.middlewares[0]({scope:c,method:'GET',originalUrl:'/admin/bank-transfers?context=company'},{},()=>{next++});assert.equal(c.hasRegistration('bankTransferAccess'),false);assert.equal(next,1)}assert.equal(b.creates(),0)
 const c=scope();for(const method of ['GET','HEAD'])b.route.middlewares[0]({scope:c,method,originalUrl:'/admin/bank-transfers?context=company'},{},()=>{});assert.equal(b.creates(),1)
})
