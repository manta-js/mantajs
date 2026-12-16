import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createMedusaContainer, MedusaError, Modules } from "@medusajs/framework/utils";
import { asValue } from "@medusajs/framework/awilix";
import * as admin from "../src/lib/admin";
import { B2BExtensionRegistry } from "../src/extensions";
import { assertInvitationIssuance, invitationToken, tokenHash, type AdmissionSettings } from "../src/lib/admission-policy";
import { PENDING_INVITATION_CONFLICT_CODE, PENDING_INVITATION_CONFLICT_MESSAGE } from "../src/lib/invitation-error-contract";
function fixture(options: { customer?: "registered" | "guest"; disabled?: boolean; noUrl?: boolean; refuse?: boolean } = {}) {
  const customers: any[] = options.customer ? [{ id: "existing", email: "buyer@example.test", has_account: options.customer === "registered", first_name: "Canonical", last_name: "Person" }] : [];
  const buyers: any[] = [], invitations: any[] = [], grants: any[] = [], locks: string[] = [];
  let customerCreates = 0;
  const settings: AdmissionSettings = { registration_mode: "review", invitations_enabled: !options.disabled, enabled: false, accept_url: options.noUrl ? null : "https://owned-store.test/account/invite" };
  const container = createMedusaContainer();
  const db = () => { const q: any = { distinctOn: () => q, select: () => q, where: () => q, whereNull: () => q, whereIn: () => q, orderBy: () => q, then: (resolve: any) => resolve([]) }; return q; };
  container.register({ logger: asValue({ info() {}, warn() {}, error() {}, debug() {} }), pg_connection: asValue(db),
    [Modules.LOCKING]: asValue({ acquire: async () => { locks.push("acquire"); }, release: async () => { locks.push("release"); } }),
    [Modules.EVENT_BUS]: asValue({ emit: async () => {}, clearGroupedEvents: async () => {}, releaseGroupedEvents: async () => {} }),
    [Modules.NOTIFICATION]: asValue({ createNotifications: async () => { throw Error("No notification may be sent synchronously by onboarding"); } }),
    [Modules.CUSTOMER]: asValue({
      listCustomers: async () => { throw Error("No automatic email-to-identity lookup before consent"); },
      createCustomers: async () => { customerCreates++; throw Error("Do not precreate a Guest"); },
      retrieveCustomer: async (id: string) => { const c = customers.find(c => c.id === id); if (!c) throw Error("Customer not found"); return c; },
    }),
    b2b_core: asValue({ retrieveCompany: async () => ({ id: "company", name: "Company", status: "active" }),
      listBuyers: async (filter: any) => buyers.filter(row => Object.entries(filter).every(([key, value]) => row[key] === value)),
      extensions: new B2BExtensionRegistry().register({ id: "test", validateBuyerGrant: () => { if (options.refuse) throw Error("grant refused"); } }),
      grantBuyer: async (company_id: string, customer_id: string, audit: any) => { const existing = buyers.find(b => b.company_id === company_id && b.customer_id === customer_id && b.active); if (existing) return existing; const row = { id: "buyer", company_id, customer_id, active: true }; buyers.push(row); grants.push({ ...row, audit }); return row; },
      listAdmissionSettings: async () => [settings],
      issueCompanyInvitation: async (company_id: string, email: string, actor: string, _expires: number, context?: { buyer_role?: string }) => {
        assertInvitationIssuance(settings);
        if (invitations.some(row => row.email === email && row.status === "pending")) throw new MedusaError(MedusaError.Types.CONFLICT, PENDING_INVITATION_CONFLICT_MESSAGE);
        const token = invitationToken();const row = { id: "invitation", company_id, email, role: context?.buyer_role ?? "member", status: "pending", token_hash: token.hash, expires_at: new Date(Date.now()+3600000), created_by: actor, delivery_status: "not_sent" };invitations.push(row);return { invitation: row, token: token.token };
      },
      recordInvitationDeliveryAtomic: async (id: string, hash: string, delivery: any) => { const row=invitations.find(row=>row.id===id);assert.equal(hash,row.token_hash);Object.assign(row,delivery);return {applied:true,invitation:row}; },
    }),
  });
  let response: any, status = 0;
  const req: any = { scope: container, method: "POST", params: { company_id: "company" }, body: { email: " Buyer@Example.test " }, auth_context: { actor_id: "merchant", actor_type: "user" } };
  const res: any = { status(code: number) { status=code;return this; }, json(value: any) { response=value;return this; } };
  return { req, res, customers, buyers, invitations, grants, locks, settings, response:()=>response, status:()=>status, customerCreates:()=>customerCreates };
}
for(const customer of [undefined,"guest","registered"] as const)test(`${customer||"new email"} always receives a pending invitation without Customer creation or active membership`,async()=>{
 const f=fixture({customer});await admin.createBuyer(f.req,f.res);const result=f.response();
 assert.equal(f.status(),201);assert.equal(result.mode,"invited");assert.equal(result.invitation.status,"pending");assert.equal(result.invitation.created_by,"merchant");assert.equal(result.buyer,undefined);assert.equal(result.customer,undefined);assert.equal(f.customerCreates(),0);assert.equal(f.customers.length,customer?1:0);assert.deepEqual(f.buyers,[]);assert.deepEqual(f.grants,[]);
 assert.equal(result.delivery.status,"not_sent");assert.ok(result.invitation_url.startsWith("https://owned-store.test/account/invite?token="));assert.ok(!("token"in result));assert.ok(!("token_hash"in result.invitation));assert.equal(tokenHash(new URL(result.invitation_url).searchParams.get("token")!),f.invitations[0].token_hash);
 if(customer)assert.equal(f.customers[0].first_name,"Canonical");
 await admin.createBuyer(f.req,f.res);assert.equal(f.status(),409);assert.equal(f.response().code,PENDING_INVITATION_CONFLICT_CODE);assert.equal(f.invitations.length,1);
});
for(const customer of ["guest","registered"] as const)test(`selected native ${customer} supplies only canonical email without editing or granting`,async()=>{
 const f=fixture({customer});f.customers.push({id:"other-account",email:"buyer@example.test",has_account:true});f.req.body={customer_id:"existing"};await admin.buyers(f.req,f.res);
 assert.equal(f.response().mode,"invited");assert.equal(f.response().invitation.email,"buyer@example.test");assert.equal(f.grants.length,0);assert.equal(f.customers.length,2);assert.equal(f.customers[0].first_name,"Canonical");
});
test("all invitees including registered accounts require enabled issuance and configured links",async()=>{
 for(const customer of [undefined,"guest","registered"] as const)for(const options of [{disabled:true},{noUrl:true}]){const f=fixture({...options,customer});await assert.rejects(admin.createBuyer(f.req,f.res),{message:/issuance is paused/});assert.equal(f.customerCreates(),0);assert.deepEqual(f.buyers,[]);assert.deepEqual(f.invitations,[]);}
});
test("inviting a registered account does not invoke activation validators before acceptance",async()=>{
 const f=fixture({customer:"registered",refuse:true});await admin.createBuyer(f.req,f.res);assert.equal(f.response().mode,"invited");assert.deepEqual(f.grants,[]);assert.equal(f.invitations.length,1);
});
test("both endpoints reject actor/Company injection and mutually exclusive targets before mutations",async()=>{
 for(const body of [{email:"buyer@example.test",actor_id:"forged"},{email:"buyer@example.test",company_id:"other"},{customer_id:"existing",email:"buyer@example.test"}]){const f=fixture({customer:"registered"});f.req.body=body;await assert.rejects(admin.buyers(f.req,f.res));assert.deepEqual(f.buyers,[]);}
 for(const extra of [{actor_id:"forged"},{customer_id:"other"},{email:"bad"},{first_name:"Overwrite"},{last_name:"Overwrite"},{phone:"Overwrite"}]){const f=fixture();Object.assign(f.req.body,extra);await assert.rejects(admin.createBuyer(f.req,f.res));assert.deepEqual(f.buyers,[]);assert.equal(f.customerCreates(),0);}
});
test("missing Company refuses before invitation or identity writes",async()=>{
 const f=fixture();f.req.scope.resolve("b2b_core").retrieveCompany=async()=>{throw Error("Company not found");};await assert.rejects(admin.createBuyer(f.req,f.res),{message:/Company not found/});assert.deepEqual(f.invitations,[]);assert.equal(f.customerCreates(),0);
});
test("generic workflow runner cannot forge onboarding actor or bypass dedicated route permissions",async()=>{
 const {guardCoreWorkflowMutation}=await import("../src/lib/workflow-http.js");for(const suffix of ["run","steps/success","steps/failure"])assert.throws(()=>guardCoreWorkflowMutation({originalUrl:`/admin/workflows-executions/b2b-create-company-buyer/${suffix}`} as any,{} as any,()=>{throw Error("bypass allowed");}),/dedicated B2B/);
});

test("Company onboarding refuses a portfolio outside the current selection before reading its target identity", async () => {
  for (const handler of [admin.buyers, admin.createBuyer]) {
    const f = fixture({ customer: "registered" });
    const { SALES_SCOPE_KEY } = await import("../src/sales-scope.js");
    f.req.scope.register({ [SALES_SCOPE_KEY]: asValue({ actor_id: "merchant", restricted: true, user_ids: [] }) });
    f.req.scope.resolve("b2b_core").listCompanies = async () => [];
    f.req.scope.resolve(Modules.CUSTOMER).retrieveCustomer = async () => { throw Error("Do not read a target identity outside the Company portfolio"); };
    await assert.rejects(() => handler(f.req, f.res), /Company resource not found/);
    assert.equal(f.grants.length, 0);
    assert.equal(f.invitations.length, 0);
  }
});

 test("Company onboarding preserves explicit Member role through both native entry points until consent", async () => {
  for (const handler of [admin.buyers, admin.createBuyer]) {
    const f = fixture(); f.req.body = { email: "member@example.test", role: "member" };
    await handler(f.req, f.res);
    assert.equal(f.status(), 201); assert.equal(f.invitations[0].role, "member");
    assert.deepEqual(f.buyers, []); assert.equal(f.customerCreates(), 0);
  }
});
test("Company onboarding defers the default to the locked invitation service and refuses unknown roles without issuance", async () => {
 const f = fixture(); await admin.createBuyer(f.req,f.res); assert.equal(f.invitations[0].role,"member");
 for (const handler of [admin.buyers,admin.createBuyer]) { const bad=fixture(); bad.req.body={email:"buyer@example.test",role:"owner"}; await assert.rejects(handler(bad.req,bad.res)); assert.equal(bad.invitations.length,0); }
});
