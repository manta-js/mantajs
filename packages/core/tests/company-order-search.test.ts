import assert from "node:assert/strict";
import { test } from "node:test";
import { DALUtils } from "@medusajs/framework/utils";
import { RawQueryFragment } from "@medusajs/framework/mikro-orm/core";
import { companyOrderSearchFilters } from "../src/lib/company-order-search";
import { companyOrderListQuery } from "../src/lib/company-order-list";
import { SALES_SCOPE_KEY, withSalesFilter } from "../src/sales-scope";
import { orderSearchMetadata } from "./fixtures/order-search-metadata";

function fragment(filter: Record<string, unknown>) {
  const result = RawQueryFragment.getKnownFragment(Object.keys(filter)[0], false);
  assert.ok(result);return result;
}
test("Company Order q reuses the actual native predicate factory, retaining native token AND and extension OR",()=>{
  const {scope,manager}=orderSearchMetadata();
  const output=companyOrderSearchFilters(scope,{q:"Acme Alex",status:["pending"]});
  assert.equal("q" in output,false);assert.deepEqual(output.status,["pending"]);assert.equal(output.$and.length,2);
  for(const [index,token] of ["Acme","Alex"].entries()){
    const [native,extension]=output.$and[index].$or;
    const expected:any=DALUtils.mikroOrmFreeTextSearchFilterOptionsFactory("Order").cond({value:token,fromEntity:"Order"},"read",manager);
    // Native numeric casts use fresh ephemeral raw keys; compare scalar and
    // address branches, and inspect the real native numeric cast separately.
    assert.deepEqual(native.$or.slice(1),expected.$or!.slice(1));
    const numericKey=Object.keys(native.$or[0])[0];assert.match(RawQueryFragment.getKnownFragment(numericKey,false)!.sql,/cast\(.*display_id as text\)/);
    assert.equal(native.$or[0][numericKey].$ilike,`%${token}%`);
    const sql=fragment(extension);assert.match(sql.sql,/search_company\.name ilike/);assert.match(sql.sql,/snapshot->'company'->>'name' ilike/);
    for(const field of ["first_name","last_name","email"])assert.ok(sql.sql.includes(`search_customer.${field} ilike`));
    assert.match(sql.sql,/search_context\.order_id = .*\.id/);assert.match(sql.sql,/search_customer\.id = .*\.customer_id/);
    assert.match(sql.sql,/search_context\.deleted_at is null/);assert.match(sql.sql,/search_company\.deleted_at is null/);assert.match(sql.sql,/search_customer\.deleted_at is null/);
    assert.deepEqual(sql.params,Array(5).fill(`%${token}%`));assert.ok(!sql.sql.includes(token));
  }
});
test("order number and custom display/email/address native branches remain searchable, including #number",()=>{
  const {scope}=orderSearchMetadata();
  const native=companyOrderSearchFilters(scope,{q:"#123"}).$and[0].$or[0].$or;
  assert.equal(Object.values<any>(native[0])[0].$ilike,"%123%");
  assert.deepEqual(native[1],{custom_display_id:{$ilike:"%123%"}});assert.deepEqual(native[2],{email:{$ilike:"%123%"}});
  for(const relation of ["shipping_address","billing_address"]){const branch=native.find((value:any)=>relation in value);assert.ok(branch);assert.ok(branch[relation].$or.some((value:any)=>"first_name" in value));assert.ok(branch[relation].$or.some((value:any)=>"company" in value));}
});
test("search joins Company/native filters before the one native count/page, without fetching IDs",()=>{
  const {scope}=orderSearchMetadata();
  const req:any={scope,filterableFields:{q:"Acme",company_id:"A",status:["pending"]},queryConfig:{fields:["id","display_id"],pagination:{skip:20,take:20,order:{display_id:"DESC"}}}};
  const input=companyOrderListQuery(req,"A");
  const filters=withSalesFilter(scope,input.variables.filters,"order");
  assert.deepEqual(input.variables.order,{display_id:"DESC",id:"ASC"});assert.equal(input.variables.skip,20);assert.equal(input.variables.take,20);
  assert.deepEqual(filters.$and[0].status,["pending"]);assert.ok(filters.$and[0].$and[0].$or.length===2);
  assert.deepEqual(fragment(filters.$and[1]).params,["A"]);assert.deepEqual(filters.$and[2],{is_draft_order:false});
});
test("unsearched/blank lists need no metadata and incompatible native search fails explicitly",()=>{
  const scope:any={resolve:()=>{throw Error("Should not resolve metadata");}};
  const original={status:["pending"]};assert.equal(companyOrderSearchFilters(scope,original),original);
  assert.deepEqual(companyOrderSearchFilters(scope,{q:"  ",...original}),original);
  assert.throws(()=>companyOrderSearchFilters({resolve:()=>({})} as any,{q:"Acme"}),/Native Order search metadata unavailable/);
});


test("search OR is conjoined with the selected sales portfolio before native pagination",()=>{
  const native=orderSearchMetadata();
  const scope:any={hasRegistration:(key:string)=>[SALES_SCOPE_KEY,"sales_representative"].includes(key),resolve:(key:string)=>{
    if(key===SALES_SCOPE_KEY)return {actor_id:"merchant",restricted:true,user_ids:["representative"]};
    if(key==="sales_representative")return {portfolioQuery:{portfolioPredicate:(column:string)=>({sql:`${column} in (?)`,bindings:["visible-company"]})}};
    return native.scope.resolve(key);
  }};
  const input=companyOrderListQuery({scope,filterableFields:{q:"Acme",company_id:"A"},queryConfig:{fields:["id"],pagination:{skip:40,take:20}}} as any,"A");
  const scoped=withSalesFilter(scope,input.variables.filters,"order");
  assert.ok(scoped.$and[0].$and[0].$and[0].$or.length===2);
  const portfolio=fragment(scoped.$and[1]);assert.match(portfolio.sql,/b2b_order_context/);assert.deepEqual(portfolio.params,["visible-company"]);
  assert.equal(input.variables.skip,40);assert.equal(input.variables.take,20);
});
