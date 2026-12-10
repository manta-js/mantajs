import test from "node:test"
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { stripTypeScriptTypes } from "node:module"
import { storeAccess, identityCustomer } from "../src/lib/commerce-policy.ts"

async function middleware(readCommerceSettings) {
  const source = await readFile(new URL("../src/api/middlewares/commerce-policy.ts",import.meta.url),"utf8")
  const body = stripTypeScriptTypes(source.replace(/^import[\s\S]*?from "[^"]+"\n/gm,"")).replace(/^export /gm,"")
  return new Function("require","storeAccess","identityCustomer","process",`${body};return enforceCommercePolicy`)(() => ({readCommerceSettings}),storeAccess,identityCustomer,{env:{}})
}
test("stored mode overrides template environment on each request",async () => {
  let mode="mixed",next=0
  const service={}
  const gate=await middleware(async value => {assert.equal(value,service);return {mode}})
  const request={scope:{resolve:name=>{assert.equal(name,"b2b_core");return service}},method:"GET",originalUrl:"/store/products",query:{}}
  const response={setHeader(){},status(value){this.code=value;return this},json(value){this.body=value}}
  await gate(request,response,()=>next++)
  assert.equal(next,1)
  mode="b2b_only"
  await gate(request,response,()=>next++)
  assert.equal(next,1);assert.equal(response.code,403)
})
test("unavailable stored policy never opens native commerce",async () => {
  const gate=await middleware(async () => {throw new Error("DB unavailable")})
  await assert.rejects(gate({scope:{resolve:()=>({})}},{},()=>{throw new Error("must not continue")}),/DB unavailable/)
})


test("B2B-only legacy company intake reaches Core unchanged for strict validation and persisted admission policy", async () => {
  const gate = await middleware(async () => ({ mode: "b2b_only" }))
  for (const body of [{ name: "Company", currency_code: "eur", billing_address: { address_1: "1 Street", city: "Paris", postal_code: "75001", country_code: "fr" } }, { malformed: true }]) {
    let next = 0
    const request = { scope: { resolve: () => ({}) }, method: "POST", originalUrl: "/store/b2b/me/companies", query: {}, body }
    const response = { setHeader() {}, status(value) { this.code = value; return this }, json(value) { this.body = value } }
    await gate(request, response, () => next++)
    assert.equal(next, 1, "The starter must let Core return review202, immediate201, invitation-only403 or malformed400")
    assert.equal(response.code, undefined)
    assert.equal(request.body, body)
  }
})
