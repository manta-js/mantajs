import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { RawQueryFragment } from "@medusajs/framework/mikro-orm/core";
import { adminAdmissionRequests } from "../src/lib/admission-api";

function harness(query: Record<string,unknown>) {
  const calls:any[]=[];
  const req:any={auth_context:{actor_type:"user",actor_id:"merchant"},query,scope:{resolve:()=>({listAndCountAdmissionRequests:async(...args:any[])=>{calls.push(args);return [[],37];}})}};
  const res:any={value:null,setHeader(){},json(value:any){this.value=value;return this;}};
  return {req,res,calls};
}
test("Access request Company/Applicant search and status are applied before count and paging",async()=>{
  const h=harness({q:" Alex_% ",status:"pending",order:"updated_at",limit:"20",offset:"40"});
  await adminAdmissionRequests(h.req,h.res);
  const [filters,config]=h.calls[0];assert.equal(filters.status,"pending");
  const predicate=Object.keys(filters).map(key=>RawQueryFragment.getKnownFragment(key,false)).find(Boolean);
  assert.ok(predicate);assert.match(predicate.sql,/payload->>'legal_name'/);assert.match(predicate.sql,/first_name/);assert.match(predicate.sql,/last_name/);assert.ok(!predicate.sql.includes("Alex"));
  assert.deepEqual(predicate.params,["%Alex\\_\\%%","%Alex\\_\\%%"]);
  assert.deepEqual(config,{take:20,skip:40,order:{updated_at:"ASC",id:"ASC"}});
  assert.equal(h.res.value.count,37);
});
test("Access list rejects unbounded paging, unsupported status/order and unauthenticated callers",async()=>{
  for(const query of [{order:"payload"},{status:"expired"},{offset:"-1"},{limit:"1000"}]){const h=harness(query);await assert.rejects(adminAdmissionRequests(h.req,h.res));assert.equal(h.calls.length,0);}
  const h=harness({});h.req.auth_context={actor_type:"customer",actor_id:"buyer"};await assert.rejects(adminAdmissionRequests(h.req,h.res));assert.equal(h.calls.length,0);
});
