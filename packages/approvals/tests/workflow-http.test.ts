import {test} from "node:test";
import assert from "node:assert/strict";
import middleware from "../src/api/middlewares";
const guard=()=>{
 const route=middleware.routes?.find(row=>row.matcher instanceof RegExp&&row.matcher.test("/admin/workflows-executions/manta-create-approvals/run"));
 assert(route,"The plugin must declare its own internal workflow HTTP boundary");assert.equal(route.middlewares?.length,1);return route.middlewares![0];
};
test("trusted Approval workflow run and continuation use only dedicated APIs",()=>{
 const reject=guard();
 for(const workflow of ["manta-create-approvals","manta-update-approvals"]){
  for(const action of ["run","steps/success","steps/failure"]){let advanced=false;
   assert.throws(()=>reject({originalUrl:`/admin/workflows-executions/${workflow}/${action}`} as any,{} as any,()=>{advanced=true;}),{type:"forbidden"});assert.equal(advanced,false);
  }
 }
});
test("the internal workflow boundary decodes exact IDs and leaves custom workflows alone",()=>{
 const reject=guard();let advanced=false;
 assert.throws(()=>reject({originalUrl:"/admin/workflows-executions/%6danta-update-approvals/run"} as any,{} as any,()=>{}),{type:"forbidden"});
 reject({originalUrl:"/admin/workflows-executions/custom-merchant-report/run"} as any,{} as any,()=>{advanced=true;});assert(advanced);
});
