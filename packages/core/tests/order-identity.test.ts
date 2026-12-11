import assert from "node:assert/strict";
import { test } from "node:test";
import { companyOrderIdentity, listOrderCompanies } from "../src/admin/commerce/order-identity";

test("Company is primary, transaction contact has a name before its current email", () => {
  assert.deepEqual(companyOrderIdentity({ email: "updated@example.test", customer: { first_name: "Wrong", last_name: "Buyer", email: "buyer@example.test" }, shipping_address: { first_name: "Alex", last_name: "Contact" }, company: {id:"company/a",name:"Current"}, b2b_context: { company_id: "company/a", snapshot: {company: {name:"At purchase"},contact_email:"stale@example.test"} } }), { company: "At purchase", companyLink: "/b2b/companies/company%2Fa", contactLink: undefined, contactName: "Alex Contact", email: "updated@example.test" });
});
test("missing names do not fabricate customer identity or invalid Company links", () => {
  assert.deepEqual(companyOrderIdentity({email:"contact@example.test",customer:{first_name:"Unrelated",email:"other@example.test"}}), {company:"—",companyLink:undefined,contactLink:undefined,contactName:undefined,email:"contact@example.test"});
  assert.equal(companyOrderIdentity({email:"contact@example.test",customer:{first_name:"  Jane ",last_name:" Doe ",email:"contact@example.test"}}).contactName,"Jane Doe");
  assert.equal(companyOrderIdentity({b2b_context:{snapshot:{contact_email:"historic@example.test"}},billing_address:{first_name:"Billing department"}}).email,"historic@example.test");
});
test("Company filter includes later pages and refuses no-progress responses", async () => {
  const calls: number[]=[];
  const options=await listOrderCompanies(async (offset) => {calls.push(offset);return {companies:offset ? [{id:"later",name:"Later"}] : Array.from({length:100},(_,i)=>({id:String(i),name:String(i)})),count:101};});
  assert.deepEqual(calls,[0,100]);assert.equal(options.at(-1)?.value,"later");
  await assert.rejects(listOrderCompanies(async()=>({companies:[],count:1})),/incomplete/i);
  await assert.rejects(listOrderCompanies(async()=>({companies:[{id:"duplicate",name:"Duplicate"}],count:2})),/incomplete/i);
  await assert.rejects(listOrderCompanies(async()=>{throw Error("Denied")}),/Denied/);
});
test("linked transaction contact takes precedence over a different delivery addressee", () => {
  const result=companyOrderIdentity({email:"alex@example.test",customer:{first_name:"Alex",last_name:"Buyer",email:"ALEX@example.test"},shipping_address:{first_name:"Delivery",last_name:"Desk"},company:{id:"live"},b2b_context:{company_id:"bound"}});
  assert.equal(result.contactName,"Alex Buyer");assert.equal(result.companyLink,"/b2b/companies/bound");
});

test("only the actual transaction Customer gets a secondary Buyer link", () => {
  assert.equal(companyOrderIdentity({email:"alex@example.test",customer:{id:"buyer/one",first_name:"Alex",email:"alex@example.test"}}).contactLink,"/b2b/buyers/buyer%2Fone");
  assert.equal(companyOrderIdentity({email:"other@example.test",customer:{id:"buyer/one",first_name:"Alex",email:"alex@example.test"},shipping_address:{first_name:"Other"}}).contactLink,undefined);
});
