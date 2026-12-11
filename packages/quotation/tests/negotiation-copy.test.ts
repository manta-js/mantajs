import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const locales = JSON.parse(readFileSync(new URL("../src/admin/i18n/index.ts",import.meta.url),"utf8").replace(/^export default /,"").trim().replace(/;$/, ""));
const components = ["negotiation-detail","offer-documents","print-proposal","payment-status","snapshot","draft-proposal"];
test("all literal interface keys used by the negotiation screens exist in English and French",()=>{
 let count=0;
 for(const component of components){
  const source=readFileSync(new URL(`../src/admin/shared/components/${component}.tsx`,import.meta.url),"utf8");
  for(const [,key] of source.matchAll(/t\("(b2b\.negotiations\.[^"]+)"/g)){
   count++;
   for(const language of ["en","fr"]){
    const value=key.split(".").reduce((row:any,part:string)=>row?.[part],locales[language].translation);
    assert.equal(typeof value,"string",`${language}: ${key}`);assert.ok(value.trim());
   }
  }
 }
 assert.ok(count>60,"the check covers forms/actions, not just the page title");
});
test("native payment and commercial follow-up values have French labels",()=>{
 const words=locales.fr.translation.b2b.negotiations;
 for(const key of ["prepare_offer","review_request","review_customer_changes","review_customer_message","await_customer_response","follow_up_customer","await_payment","created","requested","published","revision_changed","confirmed","expired","customer_message"])
  assert.ok(words.values[key],key);
 assert.equal(words.paymentStatuses.captured,"Payé");
});
