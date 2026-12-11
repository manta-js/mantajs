import { companyBuyerName } from "../src/admin/commerce/company-buyer-context.ts";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createNativeCompanyBuyer } from "../src/admin/commerce/company-buyer-create.ts";
import { adaptCoreCompanyBuyerCreate } from "../build/generation/adapt-core-company-buyer-create.mts";

test("native create submits one compensated Company-buyer command and returns the actual Customer identity",async()=>{
  const calls:{path:string;options:unknown}[]=[];
  const client={fetch:async<T>(path:string,options:unknown)=>{calls.push({path,options});return {buyer:{id:"membership",customer_id:"customer_real"}} as T;}};
  const input={email:"Buyer@Example.test",first_name:"Alex",last_name:"Buyer",phone:"123",company_id:"foreign",company_name:"Personal",actor_id:"forged"};
  const result=await createNativeCompanyBuyer(client,"company/a",input);
  assert.deepEqual(calls,[{path:"/admin/b2b/companies/company%2Fa/buyers/create",options:{method:"POST",body:{email:"Buyer@Example.test",first_name:"Alex",last_name:"Buyer",phone:"123"}}}]);
  assert.deepEqual(result,{customer:{id:"customer_real",email:"buyer@example.test"}});
});
test("missing Company refuses before a request and server errors propagate without fallback creation",async()=>{
  let calls=0;const client={fetch:async<T>():Promise<T>=>{calls++;throw Error("Membership refused");}};
  await assert.rejects(createNativeCompanyBuyer(client,"",{email:"a@example.test"}),/Company is required/);assert.equal(calls,0);
  await assert.rejects(createNativeCompanyBuyer(client,"company",{email:"a@example.test"}),/Membership refused/);assert.equal(calls,1);
});
test("Core copies the exact native create form fields/validation/error/controls and changes only Company context",async()=>{
  const form=new URL("../../dashboard/src/routes/customers/customer-create/components/create-customer-form/create-customer-form.tsx",import.meta.url);
  const original=await readFile(form,"utf8");const adapted=adaptCoreCompanyBuyerCreate(form.pathname,original,"/core");
  for(const token of ['zodResolver(CreateCustomerSchema)','email: zod.string().email()','name="first_name"','name="last_name"','name="email"','name="phone"','<Form.ErrorMessage />','toast.error(error.message)','isLoading={isPending}','<RouteFocusModal.Footer>','<RouteFocusModal.Close asChild>','useCreateCompanyBuyer(sdk.client)','handleSuccess(`/b2b/buyers/${encodeURIComponent(customer.id)}`)'])assert.ok(adapted.includes(token),token);
  assert.doesNotMatch(adapted,/company_name|useCreateCustomer\(\)|addresses|BuyerCreateForm/);
  const page=new URL("../../dashboard/src/routes/customers/customer-create/customer-create.tsx",import.meta.url);
  const modal=adaptCoreCompanyBuyerCreate(page.pathname,await readFile(page,"utf8"),"/core");
  assert.ok(modal.includes('<RouteFocusModal prev={`/b2b/companies/${encodeURIComponent(id || "")}`}>'));
  assert.throws(()=>adaptCoreCompanyBuyerCreate(form.pathname,"changed upstream","/core"),/Native Company Buyer create changed/);
});

test("Buyer creation takes its Company name only from the matching authorized parent loader", () => {
  assert.equal(companyBuyerName([{ loaderData: { company: { id: "company", name: " Atelier Rivage " } } }], "company"), "Atelier Rivage");
  assert.equal(companyBuyerName([{ data: { company: { id: "company", name: "Native router" } } }], "company"), "Native router");
  assert.equal(companyBuyerName([{ loaderData: { company: { id: "other_company", name: "Foreign Company" } } }], "company"), undefined);
  assert.equal(companyBuyerName([{ loaderData: null }, { loaderData: { company: { id: "company", name: " " } } }], "company"), undefined);
  assert.equal(companyBuyerName([{ loaderData: { company: { id: "company", name: "Hidden" } } }], undefined), undefined);
});
