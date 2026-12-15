import test from "node:test";
import assert from "node:assert/strict";
import { creditFilterState, changeCreditQuery, creditAccountQuery } from "../src/admin/routes/b2b/company-credits/table-query";
test("adding an empty Company filter keeps the native editor visible without filtering the server yet", () => {
 const next=changeCreditQuery(new URLSearchParams("offset=40"),{company_id:""});
 assert.deepEqual(creditFilterState(next),{company_id:null});assert.equal(next.has("offset"),false);
 assert.equal(creditAccountQuery(next).has("company_id"),false);
 const selected=changeCreditQuery(next,{company_id:"company_atlas",currency_code:"EUR"});
 assert.equal(creditAccountQuery(selected).get("company_id"),"company_atlas");assert.equal(creditAccountQuery(selected).get("currency_code"),"eur");
 const removed=changeCreditQuery(selected,{company_id:undefined});assert.equal("company_id" in creditFilterState(removed),false);assert.equal(removed.get("currency_code"),"EUR");
});
test("credit pagination is bounded to native twenty-row pages and filters reset it",()=>{
 assert.equal(creditAccountQuery(new URLSearchParams("offset=39")).get("offset"),"20");
 assert.equal(creditAccountQuery(new URLSearchParams("offset=-1")).get("offset"),"0");
 const page=changeCreditQuery(new URLSearchParams("company_id=company_atlas"),{offset:"20"},false);assert.equal(page.get("company_id"),"company_atlas");assert.equal(page.get("offset"),"20");
});
