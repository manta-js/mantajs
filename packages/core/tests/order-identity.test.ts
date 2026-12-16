import assert from "node:assert/strict";
import { test } from "node:test";
import { companyOrderIdentity, listOrderCompanies } from "../src/admin/commerce/order-identity";

test("Buyer stays the linked customer after transaction email or delivery contact changes", () => {
  const result = companyOrderIdentity({
    email: "updated@example.test", customer_id: "cus_buyer",
    customer: { id: "cus_buyer", first_name: "Gabriel", last_name: "Martin", email: "buyer@example.test", phone: "+33123456789" },
    shipping_address: { first_name: "Service", last_name: "Achats", phone: "+33999999999" },
    company: { id: "company/a", name: "Current" },
    b2b_context: { company_id: "company/a", snapshot: { company: { name: "At purchase" }, contact_email: "stale@example.test" } },
  });
  assert.deepEqual(result, { company: "At purchase", companyLink: "/b2b/companies/company%2Fa", contactLink: "/b2b/buyers/cus_buyer", contactName: "Gabriel Martin", email: "buyer@example.test", phone: "+33123456789", transactionEmail: "updated@example.test" });
});
test("missing or mismatched customers never borrow a delivery or billing identity", () => {
  const missing = companyOrderIdentity({ email: "contact@example.test", shipping_address: { first_name: "Delivery" }, billing_address: { first_name: "Billing" } });
  assert.equal(missing.contactName, undefined); assert.equal(missing.contactLink, undefined); assert.equal(missing.email, undefined); assert.equal(missing.transactionEmail, "contact@example.test");
  const mismatch = companyOrderIdentity({ customer_id: "expected", customer: { id: "other", first_name: "Unrelated", email: "other@example.test" } });
  assert.equal(mismatch.contactName, undefined); assert.equal(mismatch.contactLink, undefined); assert.equal(mismatch.email, undefined);
  assert.equal(companyOrderIdentity({ customer: { first_name: "  Jane ", last_name: " Doe ", email: "jane@example.test" } }).contactName, "Jane Doe");
  assert.equal(companyOrderIdentity({ b2b_context: { snapshot: { contact_email: "historic@example.test" } } }).transactionEmail, "historic@example.test");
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

test("Buyer links follow customer IDs independently of transaction email", () => {
  assert.equal(companyOrderIdentity({email:"alex@example.test",customer:{id:"buyer/one",first_name:"Alex",email:"alex@example.test"}}).contactLink,"/b2b/buyers/buyer%2Fone");
  assert.equal(companyOrderIdentity({email:"other@example.test",customer:{id:"buyer/one",first_name:"Alex",email:"alex@example.test"},shipping_address:{first_name:"Other"}}).contactLink,"/b2b/buyers/buyer%2Fone");
});
