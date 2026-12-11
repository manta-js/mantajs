import test from "node:test"
import assert from "node:assert/strict"
import { customerPasswordResetLink } from "../src/lib/customer-password-reset.ts"
test("Customer reset links use only the trusted storefront origin and encode the native token",()=>{
 const url=new URL(customerPasswordResetLink("https://store.example.test", "signed.token/value"))
 assert.equal(url.origin,"https://store.example.test");assert.equal(url.pathname,"/reset-password");assert.equal(url.searchParams.get("token"),"signed.token/value")
 assert.match(customerPasswordResetLink("http://127.0.0.1:8000","token"),/^http:\/\/127/)
})
test("Recovery refuses unsafe or ambiguous configured destinations",()=>{
 for(const base of [undefined,"http://external.example.test","https://user:pass@store.example.test","https://store.example.test?redirect=foreign","https://store.example.test#token"])
 assert.throws(()=>customerPasswordResetLink(base,"token"))
})

test("real reset subscriber sends rendered native Cloud content and sender outside local capture",async()=>{
 const [{readFileSync},{createRequire},{runInNewContext},{default:ts},helpers]=await Promise.all([import('node:fs'),import('node:module'),import('node:vm'),import('typescript'),import('../src/lib/customer-password-reset.ts')])
 const require=createRequire(import.meta.url),native=require('@medusajs/framework/utils')
 const {MedusaCloudEmailNotificationProvider}=require(require.resolve('@medusajs/notification').replace(/index\.js$/,'providers/medusa-cloud-email.js'))
 const code=ts.transpileModule(readFileSync(new URL('../src/subscribers/customer-password-reset.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2021}}).outputText
 const module={exports:{}},environment={STARTER_STOREFRONT_URL:'https://shop.example.test',MANTA_EMAIL_FROM:'Shop <sender@example.test>'}
 runInNewContext(code,{module,exports:module.exports,URL,process:{env:environment},require:id=>id==='../lib/customer-password-reset'?helpers:require(id)})
 const original=globalThis.fetch,calls=[],provider=new MedusaCloudEmailNotificationProvider({},{api_key:'fixture-only',endpoint:'https://cloud.example.test'})
 globalThis.fetch=async(url,init)=>{calls.push({url,body:JSON.parse(init.body)});return new Response('{"id":"unit-captured"}',{status:200})}
 try{
  const notifications=[],container={resolve:key=>{assert.equal(key,native.Modules.NOTIFICATION);return{createNotifications:async input=>{notifications.push(input);return provider.send(input)}}}}
  const data={entity_id:'buyer@example.test',actor_type:'customer',token:'native.token/with<&'}
  await module.exports.default({event:{data},container})
  assert.equal(notifications.length,1);assert.equal(calls.length,1)
  const sent=calls[0].body
  assert.equal(sent.to,data.entity_id);assert.equal(sent.from,environment.MANTA_EMAIL_FROM);assert.equal(sent.template,'customer-password-reset')
  assert.equal(sent.content.subject,'Reset your password');assert.match(sent.content.html,/Reset password/)
  assert(sent.content.html.includes(sent.data.reset_url.replaceAll('&','&amp;')),'Rendered HTML did not contain the native reset destination')
  const destination=new URL(sent.data.reset_url);assert.equal(destination.origin,environment.STARTER_STOREFRONT_URL);assert.equal(destination.pathname,'/reset-password');assert.equal(destination.searchParams.get('token'),data.token)
  await module.exports.default({event:{data:{...data,actor_type:'user'}},container});assert.equal(calls.length,1)
 }finally{globalThis.fetch=original}
})

test("reset email helpers validate the same explicit Cloud sender and trusted destination",async()=>{
 const {customerPasswordResetEmailContent,customerPasswordResetEmailFrom}=await import('../src/lib/customer-password-reset.ts')
 assert.equal(customerPasswordResetEmailFrom({}),undefined)
 assert.equal(customerPasswordResetEmailFrom({RESEND_FROM_EMAIL:'resend@example.test'}),undefined)
 assert.equal(customerPasswordResetEmailFrom({MANTA_EMAIL_FROM:'Shop <sender@example.test>'}),'Shop <sender@example.test>')
 for(const from of ['bad',' sender@example.test','A, B <sender@example.test>','Shop\u2028Name <sender@example.test>','sender@example.test\r\nBcc: other@example.test'])
  assert.throws(()=>customerPasswordResetEmailFrom({MANTA_EMAIL_FROM:from}),/MANTA_EMAIL_FROM/)
 for(const destination of ['javascript:alert(1)','http://external.example.test/reset-password?token=x','https://shop.example.test/other?token=x','https://shop.example.test/reset-password?token=x&extra=y'])
  assert.throws(()=>customerPasswordResetEmailContent(destination))
})
