import assert from "node:assert/strict";
import test from "node:test";
import { companyCustomerRelation } from "../src/lib/company-customer-relation";
test("Company association includes historical membership and only actual invitation identities",()=>{
 const result=companyCustomerRelation("customer");
 assert.match(result.sql,/association_buyer.customer_id = customer.id/);
 assert.doesNotMatch(result.sql,/active = true|personal_order/);
 assert.match(result.sql,/accepted_customer_id = customer.id/);
 assert.doesNotMatch(result.sql,/lower|has_account|\.email/);
 assert.deepEqual(result.bindings,[]);
});
test("Portfolio predicates apply to both membership and invitations without granting access",()=>{
 const result=companyCustomerRelation("customer",column=>({sql:`${column} in (?)`,bindings:["portfolio"]}));
 assert.match(result.sql,/association_buyer.company_id in \(\?\)/);
 assert.match(result.sql,/association_invitation.company_id in \(\?\)/);
 assert.deepEqual(result.bindings,["portfolio","portfolio"]);
 assert.doesNotMatch(result.sql,/update |insert |delete from /i);
});
