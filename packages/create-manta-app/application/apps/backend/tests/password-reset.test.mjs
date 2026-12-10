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
