import { strict as assert } from "node:assert";
import { test } from "node:test";
import { GET as context } from "../src/api/admin/b2b/sales-representative-context/route";
import { GET as representatives } from "../src/api/admin/b2b/sales-representatives/route";
import { GET as current, POST as assign } from "../src/api/admin/b2b/companies/[company_id]/sales-representative/route";

function fixture(actor_type = "user") {
  const calls: unknown[] = [];
  let response: any;
  const req: any = {auth_context:{actor_type,actor_id:"actor"},params:{company_id:"co"},query:{},scope:{resolve:(name:string)=>name === "b2b_core" ? {retrieveCompany:async(id:string)=>{calls.push(["company",id]);return {id};}} : {
    effectiveRepresentatives:async(ids:string[])=>{calls.push(["effective",ids]);return {co:[{user_id:"rep",name:"Alice"}]};},
    setCompanyRepresentative:async(...args:unknown[])=>{calls.push(["assign",...args]);return {user_id:args[1],name:"Bob"};},
    listRepresentatives:async(...args:unknown[])=>{calls.push(["list",...args]);return {sales_representatives:[],count:0,limit:args[0],offset:args[1]};},
  }}};
  const res:any={json:(body:any)=>{response=body;}};
  return {req,res,calls,response:()=>response};
}

test("capability context never imposes a commercial access mode",async()=>{
  const f=fixture();await context(f.req,f.res);
  assert.deepEqual(f.response(),{installed:true,user_id:"actor",restricted:false,profile:null});
  assert.deepEqual(f.calls,[]);
  const customer=fixture("customer");await assert.rejects(()=>context(customer.req,customer.res),/Native Admin/);
});
test("Company assignment validates strict body and actor separately",async()=>{
  const f=fixture();f.req.body={user_id:"rep"};await assign(f.req,f.res);
  assert.deepEqual(f.calls,[["company","co"],["assign","co","rep","actor"]]);
  for(const body of [{},{user_id:12},{user_id:""},{user_id:"rep",mode:"restricted"},{user_id:"rep",representatives:[]}]) {
    f.req.body=body;await assert.rejects(()=>assign(f.req,f.res),/Use/);
  }
  f.req.body={user_id:null};await assign(f.req,f.res);
  assert.deepEqual(f.calls.at(-1),["assign","co",null,"actor"]);
});
test("direct Company access is checked through Core before returning representative",async()=>{
  const f=fixture();await current(f.req,f.res);
  assert.deepEqual(f.calls,[["company","co"],["effective",["co"]]]);
  f.req.scope.resolve=(name:string)=>name === "b2b_core" ? {retrieveCompany:async()=>{throw new Error("Company not found");}} : assert.fail("Sales must not be resolved");
  await assert.rejects(()=>current(f.req,f.res),/Company not found/);
});
test("representative pagination refuses arrays and malformed query values",async()=>{
  const f=fixture();await representatives(f.req,f.res);
  assert.deepEqual(f.calls,[["list",50,0,""]]);
  for(const query of [{limit:["20"]},{offset:"0 OR 1=1"},{q:["Alice"]}]) {
    f.req.query=query;await assert.rejects(()=>representatives(f.req,f.res),/pagination/);
  }
});
