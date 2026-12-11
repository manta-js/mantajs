import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { companyBuyerDirectory } from "../src/lib/company-buyer-directory";
test("Company directory includes real identities associated by membership OR invitation before count and pagination",async()=>{
 const calls:any[]=[];
 const scope={resolve:()=>({raw:async(sql:string,bindings:unknown[])=>{calls.push([sql,bindings]);return sql.startsWith("select count")?{rows:[{count:24}]}:{rows:[{customer_id:"actual_native_customer",email:"native@example.test",has_account:true,buyer_id:null,active:false,invitation_id:"actual_invitation",invitation_status:"pending",delivery_status:"sent"}]};}})} as any;
 const result=await companyBuyerDirectory(scope,"company_A","Martin",20,20);
 assert.equal(result.count,24);assert.equal(result.offset,20);assert.equal(result.buyers[0].customer.id,"actual_native_customer");
 assert.equal(result.buyers[0].buyer_id,null);assert.equal(result.buyers[0].active,false);assert.equal(result.buyers[0].invitation_status,"pending");
 assert.equal(result.buyers[0].customer.has_account,true);assert.equal(result.buyers[0].delivery_status,"sent");
 for(const [sql,bindings] of calls){assert.match(sql,/membership.id is not null or invitation.id is not null/);assert.match(sql,/c.has_account = true and status <> 'accepted' and lower/);assert.match(sql,/status = 'accepted' and accepted_customer_id = c.id/);assert.deepEqual(bindings.slice(0,5),["company_A","company_A","%Martin%","%Martin%","%Martin%"]);}
 assert.match(calls[1][0],/limit \? offset \?/);assert.deepEqual(calls[1][1].slice(-2),[20,20]);
});

test("Buyer Companies retain pending invitations without manufacturing a membership or using personal account state",async()=>{
 const {withBuyerCompanies}=await import("../src/lib/buyers");
 const scope={resolve:()=>({listBuyers:async()=>[{id:"membership_A",customer_id:"native",company_id:"A",active:true}],listCompanies:async()=>[{id:"A",name:"Company A",status:"active"},{id:"B",name:"Company B",status:"active"}],raw:async(sql:string)=>{assert.match(sql,/distinct on \(customer.id, invitation.company_id\)/);assert.match(sql,/accepted_customer_id = customer.id/);assert.match(sql,/customer.has_account = true and invitation.status <> 'accepted' and lower/);return {rows:[{customer_id:"native",company_id:"A",id:"invite_A",status:"accepted",delivery_status:"sent"},{customer_id:"native",company_id:"B",id:"invite_B",status:"pending",expires_at:new Date(Date.now()+60000),delivery_status:"failed"}]};}})} as any;
 const [customer]=await withBuyerCompanies(scope,[{id:"native",has_account:true}]);
 assert.equal(customer.has_account,true);assert.equal(customer.b2b_companies.length,2);
 const a=customer.b2b_companies.find(company=>company.company_id==="A")!;const b=customer.b2b_companies.find(company=>company.company_id==="B")!;
 assert.equal(a.active,true);assert.equal(a.invitation_status,"accepted");assert.equal(b.active,false);assert.equal(b.buyer_id,null);assert.equal(b.invitation_status,"pending");assert.equal(b.delivery_status,"failed");
 assert.equal("b2b_lifecycle" in customer,false);
});


test("Customer classification allows email association only for registered accounts, without restricting exact accepted identities or memberships",async()=>{
 const {companyCustomerRelation}=await import("../src/lib/company-customer-relation");
 const relation=companyCustomerRelation("c",column=>({sql:`${column} = ?`,bindings:["company"]}));
 assert.match(relation.sql,/association_buyer.customer_id = c.id/);
 assert.match(relation.sql,/association_invitation.accepted_customer_id = c.id or \(association_invitation.status <> 'accepted' and c.has_account = true and lower/);
 assert.deepEqual(relation.bindings,["company","company"]);
});
