import "reflect-metadata";
import test from "node:test";
import assert from "node:assert/strict";
import { requireCompany } from "../src/lib/context";

test("capabilities use the current membership, including after a role change", async () => {
  const memberships = [
    {company_id:"a",customer_id:"pat",role:"admin",active:true},
    {company_id:"b",customer_id:"pat",role:"member",active:true}
  ];
  const scope:any={resolve:()=>({
    retrieveCustomer:async()=>({id:"pat"}),
    retrieveCompany:async(id:string)=>({id,status:"active"}),
    listBuyers:async({company_id}:any)=>memberships.filter(b=>b.company_id===company_id)
  })};
  await requireCompany(scope,"a","pat","invitations.manage");
  await assert.rejects(requireCompany(scope,"b","pat","invitations.manage"), /Company Admin/);
  await requireCompany(scope,"b","pat","carts.prepare");
  memberships[0].role="member";
  await assert.rejects(requireCompany(scope,"a","pat","members.manage"), /Company Admin/);
  memberships[1].active=false;
  await assert.rejects(requireCompany(scope,"b","pat","orders.place"));
});
