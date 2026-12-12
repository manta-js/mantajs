import "reflect-metadata";
import test from "node:test";
import assert from "node:assert/strict";
import {salesResourceSql,SALES_SCOPE_KEY} from "../src/sales-scope";
function scope(selection:any){const query={portfolioPredicate:()=>({sql:"current_company",bindings:[]}),anyRepresentativePredicate:()=>({sql:"current_company",bindings:[]}),groupPredicate:()=>({sql:"false",bindings:[]}),orderPredicate:(column:string,ids:string[])=>({sql:`frozen_order(${column})`,bindings:ids}),anyOrderRepresentativePredicate:(column:string)=>({sql:`has_order_responsible(${column})`,bindings:[]})};return {hasRegistration:()=>true,resolve:(name:string)=>name===SALES_SCOPE_KEY?selection:{portfolioQuery:query}} as any;}
test("explicit My orders tracks frozen responsibility rather than current Company assignment",()=>{const result=salesResourceSql(scope({actor_id:"u1",restricted:false,user_ids:["u1"]}),"order","o");assert.deepEqual(result,{sql:"frozen_order(o.id)",bindings:["u1"]});});
test("All orders adds no personal predicate; unassigned uses the historic fact",()=>{assert.equal(salesResourceSql(scope({actor_id:"u1",restricted:false}),"order","o"),undefined);assert.deepEqual(salesResourceSql(scope({actor_id:"u1",restricted:false,unassigned:true}),"order","o"),{sql:"not (has_order_responsible(o.id))",bindings:[]});});
