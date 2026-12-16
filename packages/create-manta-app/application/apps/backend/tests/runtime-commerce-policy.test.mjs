import test from "node:test"
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { stripTypeScriptTypes } from "node:module"
import { storeAccess, identityCustomer } from "../src/lib/commerce-policy.ts"
import { registerBankTransferAccess } from "../src/lib/bank-transfer-registration.ts"

function coreScope(service = {}) {
  return {
    resolve(name) { assert.equal(name, "b2b_core"); return service },
    hasRegistration: name => name === "b2b_core",
    register() { assert.fail("An absent Bank plugin must not register an adapter") },
  }
}

async function middleware(readCommerceSettings) {
  const source = await readFile(new URL("../src/api/middlewares/commerce-policy.ts",import.meta.url),"utf8")
  const body = stripTypeScriptTypes(source.replace(/^import[\s\S]*?from "[^"]+"\n/gm,"")).replace(/^export /gm,"")
  return new Function("require","storeAccess","identityCustomer","registerBankTransferAccess","process",`${body};return enforceCommercePolicy`)(() => ({readCommerceSettings}),storeAccess,identityCustomer,registerBankTransferAccess,{env:{}})
}
test("Core instance mode controls each request",async () => {
  let mode="mixed",next=0
  const service={}
  const gate=await middleware(async value => {assert.equal(value,service);return {mode}})
  const request={scope:coreScope(service),method:"GET",originalUrl:"/store/products",query:{}}
  const response={setHeader(){},status(value){this.code=value;return this},json(value){this.body=value}}
  await gate(request,response,()=>next++)
  assert.equal(next,1)
  mode="b2b_only"
  await gate(request,response,()=>next++)
  assert.equal(next,1);assert.equal(response.code,403)
})
test("unavailable Core policy never opens native commerce",async () => {
  const gate=await middleware(async () => {throw new Error("Core configuration unavailable")})
  await assert.rejects(gate({scope:coreScope(),method:"GET",originalUrl:"/store/products",query:{}},{},()=>{throw new Error("must not continue")}),/Core configuration unavailable/)
})


test("B2B-only legacy company intake reaches Core unchanged for strict validation and persisted admission policy", async () => {
  const gate = await middleware(async () => ({ mode: "b2b_only" }))
  for (const body of [{ name: "Company", currency_code: "eur", billing_address: { address_1: "1 Street", city: "Paris", postal_code: "75001", country_code: "fr" } }, { malformed: true }]) {
    let next = 0
    const request = { scope: coreScope(), method: "POST", originalUrl: "/store/b2b/me/companies", query: {}, body }
    const response = { setHeader() {}, status(value) { this.code = value; return this }, json(value) { this.body = value } }
    await gate(request, response, () => next++)
    assert.equal(next, 1, "The starter must let Core return review202, immediate201, invitation-only403 or malformed400")
    assert.equal(response.code, undefined)
    assert.equal(request.body, body)
  }
})

test("anonymous Lists capability discovery reaches the native key-protected controller in stored B2B-only mode", async () => {
  const gate = await middleware(async () => ({mode:"b2b_only"}));
  for (const [method, path, allowed] of [
    ["GET", "/store/lists-settings", true],
    ["GET", "/store/lists-settings?locale=fr", true],
    ["POST", "/store/lists-settings", false],
    ["HEAD", "/store/lists-settings", false],
    ["GET", "/store/lists-settings/private", false],
    ["GET", "/store/lists-settings%2f", false],
    ["GET", "/store/lists?context=personal", false],
    ["POST", "/store/lists", false],
    ["GET", "/store/list-templates", false],
  ]) {
    let continued = false;
    const request = {scope:coreScope(), method, originalUrl:path, query:{}};
    const response = {headers:{},setHeader(name,value){this.headers[name]=value},status(value){this.code=value;return this},json(value){this.body=value}};
    await gate(request,response,()=>{continued=true});
    assert.equal(continued,allowed,`${method} ${path}`);
    assert.equal(response.headers["Cache-Control"],"private, no-store");
    assert.equal(response.code,allowed ? undefined : 403);
    assert.equal(request.auth_context,undefined,"Discovery requires no manufactured customer or company context");
  }
});

test("native backend without Core bypasses Company policy without resolving an optional package",async()=>{
 let next=0;
 const gate=await middleware(()=>{throw new Error("Core is not installed")});
 await gate({scope:{hasRegistration:()=>false}}, {},()=>next++);
 assert.equal(next,1);
});
