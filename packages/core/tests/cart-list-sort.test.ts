import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { cartsCollection } from "../src/lib/admin-carts";
import { SALES_SCOPE_KEY } from "../src/sales-scope";

// Query-builder boundary: verifies selection/count/order happen before paging.
// Real PostgreSQL execution and native HTTP UI remain integration checks.
function harness(query: Record<string,unknown>) {
  const calls: {method:string;args:any[]}[]=[];
  const selected:any={};
  for(const method of ["innerJoin","whereNull","where","whereRaw","select","orderBy","limit","offset"])selected[method]=(...args:any[])=>{calls.push({method,args});return selected;};
  selected.clone=()=>selected;
  selected.countDistinct=async(...args:any[])=>{calls.push({method:"countDistinct",args});return [{total:"0"}];};
  selected.then=(resolve:any)=>Promise.resolve([]).then(resolve);
  const svc={listAndCountCartContexts:async()=>{throw Error("explicit Cart sort must not sort context timestamps");}};
  const scope={hasRegistration:(key:string)=>[SALES_SCOPE_KEY,"sales_representative"].includes(key),resolve:(key:string)=>{
    if(key===ContainerRegistrationKeys.PG_CONNECTION)return (table:string)=>{calls.push({method:"from",args:[table]});return selected;};
    if(key===SALES_SCOPE_KEY)return {actor_id:"merchant",restricted:true,user_ids:["representative"]};
    if(key==="sales_representative")return {portfolioQuery:{portfolioPredicate:(column:string,ids:string[])=>({sql:`${column} in (?)`,bindings:ids})}};
    return svc;
  }};
  const req:any={query,scope};const res:any={value:null,json(value:any){this.value=value;return this;}};
  return {req,res,calls};
}
test("explicit Cart sort uses actual Cart timestamps and retains Company/portfolio/search before count",async()=>{
  const h=harness({company_id:"company",q:"Alex",order:"-updated_at",offset:"40",limit:"20"});
  await cartsCollection(h.req,h.res);
  assert.deepEqual(h.calls.find(c=>c.method==="from")?.args,["b2b_cart_context as ctx"]);
  assert.deepEqual(h.calls.find(c=>c.method==="innerJoin")?.args,["cart as c","c.id","ctx.cart_id"]);
  assert.deepEqual(h.calls.filter(c=>c.method==="whereNull").map(c=>c.args),[["ctx.deleted_at"],["c.deleted_at"]]);
  assert.ok(h.calls.some(c=>c.method==="where"&&c.args[0]==="ctx.company_id"&&c.args[1]==="company"));
  assert.ok(h.calls.some(c=>c.method==="whereRaw"&&c.args[0]==="ctx.company_id in (?)"&&c.args[1][0]==="representative"));
  const search=h.calls.find(c=>c.method==="whereRaw"&&c.args[0].includes("buyer.first_name"));assert.ok(search);assert.equal(search.args[0].includes("Alex"),false);assert.equal(search.args[1].length,7);
  const countIndex=h.calls.findIndex(c=>c.method==="countDistinct");assert.ok(h.calls.findIndex(c=>c===search)<countIndex);
  assert.deepEqual(h.calls.filter(c=>c.method==="orderBy").map(c=>c.args),[["c.updated_at","desc"],["c.id","asc"]]);
  assert.deepEqual(h.calls.find(c=>c.method==="limit")?.args,[20]);assert.deepEqual(h.calls.find(c=>c.method==="offset")?.args,[40]);
  assert.deepEqual(h.res.value,{carts:[],count:0,offset:40,limit:20});
});
test("Cart sorting refuses nonpersisted Total and arbitrary SQL before resolving a database",async()=>{
  for(const order of ["total","-total","created_at desc; drop table cart"]){const h=harness({order});await assert.rejects(cartsCollection(h.req,h.res));assert.equal(h.calls.length,0);}
});

test("explicit Cart sort fails closed when a selected portfolio capability is unavailable",async()=>{
  const h=harness({order:"-updated_at"});
  h.req.scope.hasRegistration=(key:string)=>key===SALES_SCOPE_KEY;
  await cartsCollection(h.req,h.res);
  assert.ok(h.calls.some(c=>c.method==="whereRaw"&&c.args[0]==="false"));
  assert.deepEqual(h.res.value.carts,[]);
});
test("Cart search treats SQL wildcard characters as literal text",async()=>{
  const h=harness({order:"-updated_at",q:"%_"});
  await cartsCollection(h.req,h.res);
  const search=h.calls.find(c=>c.method==="whereRaw"&&c.args[0].includes("buyer.first_name"));
  assert.ok(search);
  assert.ok(search.args[1].every((value:string)=>value==="%\\%\\_%"));
});
