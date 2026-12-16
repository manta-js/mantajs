import { companyBuyerName } from "../src/admin/commerce/company-buyer-context.ts";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createNativeCompanyBuyer } from "../src/admin/commerce/company-buyer-create.ts";
import { adaptCoreCompanyBuyerCreate } from "../build/generation/adapt-core-company-buyer-create.mts";

test("Company create client sends one email-only command and accepts only an invitation receipt for every identity",async()=>{
 const calls:any[]=[];const invited={mode:"invited",invitation:{id:"invite",status:"pending"},delivery:{status:"not_sent"}};
 const client={fetch:async<T>(path:string,options:unknown)=>{calls.push({path,options});return invited as T;}};
 const result=await createNativeCompanyBuyer(client,"company/a",{email:"Buyer@Example.test",first_name:"Do not overwrite",phone:"123",company_id:"forged"} as any);
 assert.equal(result,invited);assert.deepEqual(calls,[{path:"/admin/b2b/companies/company%2Fa/buyers/create",options:{method:"POST",body:{email:"Buyer@Example.test"}}}]);
 await assert.rejects(createNativeCompanyBuyer({fetch:async<T>()=>({mode:"granted",buyer:{customer_id:"actual"},customer:{has_account:true}}) as T},"company",{email:"registered@example.test"}),/incomplete/);
 const invitation={mode:"invited",invitation:{id:"invite",email:"new@example.test"},invitation_url:"https://owned-store.test/account?token=transient",delivery:{status:"not_sent"}};
 assert.equal(await createNativeCompanyBuyer({fetch:async<T>()=>invitation as T},"company",{email:"new@example.test"}),invitation);
});
test("missing Company, malformed response and server refusal never fall back to Guest creation or a second call",async()=>{
 let calls=0;const client={fetch:async<T>():Promise<T>=>{calls++;throw Error("Membership refused");}};
 await assert.rejects(createNativeCompanyBuyer(client,"",{email:"a@example.test"}),/Company is required/);assert.equal(calls,0);
 await assert.rejects(createNativeCompanyBuyer(client,"company",{email:"a@example.test"}),/Membership refused/);assert.equal(calls,1);
 await assert.rejects(createNativeCompanyBuyer({fetch:async<T>()=>({buyer:{customer_id:"old-contract"}}) as T},"company",{email:"a@example.test"}),/incomplete/);
});
test("Company adaptation keeps native email validation/form controls and renders a receipt instead of redirecting to a nonexistent Guest",async()=>{
 const form=new URL("../../dashboard/src/routes/customers/customer-create/components/create-customer-form/create-customer-form.tsx",import.meta.url),original=await readFile(form,"utf8"),adapted=adaptCoreCompanyBuyerCreate(form.pathname,original,"/core");
 for(const token of ['zodResolver(CreateCustomerSchema)','email: zod.string().email()','name="email"','<Form.ErrorMessage />','toast.error(invitationErrorMessage(error))','isLoading={isPending}','<RouteFocusModal.Footer>','<RouteFocusModal.Close asChild>','useCreateCompanyBuyer(sdk.client)','BuyerOnboardingReceiptView receipt={receipt}','setReceipt(result); reset();'])assert.ok(adapted.includes(token),token);
 assert.doesNotMatch(adapted,/CompanyRoleSelect|name="role"|data\.role|role:/);
 assert.doesNotMatch(adapted,/name="(?:company_name|first_name|last_name|phone)"|useCreateCustomer\(\)|handleSuccess\(`\/b2b\/buyers/);
 const page=new URL("../../dashboard/src/routes/customers/customer-create/customer-create.tsx",import.meta.url);const modal=adaptCoreCompanyBuyerCreate(page.pathname,await readFile(page,"utf8"),"/core");assert.ok(modal.includes('<RouteFocusModal prev={`/b2b/companies/${encodeURIComponent(id || "")}`}>'));
 assert.equal(adaptCoreCompanyBuyerCreate("/b2c/unrelated.tsx",original,"/core"),original);
 assert.throws(()=>adaptCoreCompanyBuyerCreate(form.pathname,"changed upstream","/core"),/Native Company Buyer create changed/);
});
test("Company name derives only from the loaded native route match",()=>{
 assert.equal(companyBuyerName([{data:{company:{id:"company",name:"Atelier"}}}] as any,"company"),"Atelier");assert.equal(companyBuyerName([{data:{company:{id:"foreign",name:"Not this Company"}}}] as any,"company"),undefined);
});

test("Company invite client only sends email even with stale role input", async()=>{
 let body:unknown; const client={fetch:async<T>(_path:string,options:{body:unknown})=>{body=options.body; return {mode:"invited",invitation:{id:"invitation"}} as T;}};
 await createNativeCompanyBuyer(client,"company",{email:"buyer@example.test",role:"member"} as any);
 assert.deepEqual(body,{email:"buyer@example.test"});
});
