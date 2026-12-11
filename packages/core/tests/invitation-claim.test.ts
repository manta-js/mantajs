import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createMedusaContainer, Modules, ContainerRegistrationKeys, MedusaModuleType } from "@medusajs/framework/utils";
import { asValue } from "@medusajs/framework/awilix";
import { claimCompanyInvitation } from "../src/lib/invitation-claim-api";
const token = "a".repeat(43);
function fixture(options: { account?: boolean; bound?: boolean; wrongEmail?: boolean; foreignBinding?: boolean; metadataFailure?: boolean; finalFailure?: boolean; multipleProviders?: boolean; noCustomer?: boolean; concurrentBinding?: boolean } = {}) {
  const customer = { id: "guest", email: "invited@example.test", has_account: options.account ?? false, first_name:"Historical", last_name:"Guest", metadata:{historical_order_id:"order_guest"} };
  const identity: any = { id: "identity", app_metadata: options.bound ? { customer_id: "foreign" } : {}, provider_identities: [{ provider: "emailpass", entity_id: options.wrongEmail ? "wrong@example.test" : customer.email }] };
  if (options.multipleProviders) identity.provider_identities.push({ provider: "oauth", entity_id: customer.email });
  const invitation = { id: "invitation", company_id: "company", email: customer.email, status: "pending", expires_at: new Date(Date.now() + 100000), token_issued_at: new Date() };
  const writes: string[] = [], locks = new Set<string>(); let companyReads = 0; const customers:any[] = options.noCustomer ? [] : [customer];
  const db = () => ({ target: "", whereNull() { return this; }, whereRaw(_sql: string, values: string[]) { this.target = values[0]; return this; }, async select() { return (options.foreignBinding && this.target === "guest") || identity.app_metadata.customer_id === this.target ? [{ id: "binding" }] : []; } });
  // This real workflow ModuleProxy boundary intentionally matches native Auth.
  // Untagged shared contexts are replaced by LocalWorkflow, losing the row lock.
  class AuthModuleFixture { static __type = MedusaModuleType; MedusaContextIndex_ = { retrieveAuthIdentity: 2, updateAuthIdentities: 1 }; }
  let transaction: { manager: any; entity: any } | null = null;
  const nativeAuth = Object.assign(new AuthModuleFixture(), {
    baseRepository_: { transaction: async (run: any) => {
      const previous = structuredClone(identity.app_metadata);
      const manager = { execute: async () => [{ id: identity.id, app_metadata: structuredClone(identity.app_metadata) }] };
      transaction = { manager, entity: null };
      try { return await run(manager); }
      catch (error) { identity.app_metadata = previous; throw error; }
      finally { transaction = null; }
    } },
    authIdentityService_: { retrieve: async (_id: string, _config: unknown, context: any) => {
      assert.equal(context.transactionManager, transaction?.manager);
      assert(transaction); transaction.entity ??= structuredClone(identity); return transaction.entity;
    } },
    retrieveAuthIdentity: async () => structuredClone(identity),
    updateAuthIdentities: async (input: any, context?: any) => {
      if (transaction) assert.equal(context?.transactionManager, transaction.manager, "The native ModuleProxy discarded the untyped transaction context");
      if (options.metadataFailure) throw new Error("metadata write refused");
      writes.push("metadata");
      // Native DAL uses manager.assign(...,{mergeObjectProperties:true}). A
      // missing key only disappears if the managed entity was replaced first.
      if (transaction) { transaction.entity ??= structuredClone(identity); transaction.entity.app_metadata = { ...transaction.entity.app_metadata, ...input.app_metadata }; identity.app_metadata = structuredClone(transaction.entity.app_metadata); }
      else identity.app_metadata = { ...identity.app_metadata, ...input.app_metadata };
      return structuredClone(identity);
    },
  });
  const container = createMedusaContainer();
  container.register({
    b2b_core: asValue({ listCompanyInvitations: async () => [invitation], retrieveCompany: async () => { companyReads++; if (options.concurrentBinding && companyReads >= 3) identity.app_metadata = { customer_id: "concurrent-customer", merchant_note: "preserved" }; return { id: "company", status: options.finalFailure && companyReads >= 3 ? "suspended" : "active" }; }, listBuyers: async () => [] }),
    [Modules.AUTH]: asValue(nativeAuth),
    [Modules.CUSTOMER]: asValue({
      listCustomers: async (filter:any) => customers.filter(c => (!filter.has_account || c.has_account===true) && (!filter.email || c.email.toLowerCase()===(typeof filter.email==="string"?filter.email:filter.email.$ilike.replaceAll("\\", "")).toLowerCase())).map(c=>structuredClone(c)),
      createCustomers: async ([input]:any[]) => {writes.push("create");const created={...input,id:"created"};customers.push(created);return[structuredClone(created)];},
      deleteCustomers: async(ids:string[]) => {writes.push("delete");assert.deepEqual(ids,["created"]);const index=customers.findIndex(c=>c.id==="created");if(index>=0)customers.splice(index,1);},
      retrieveCustomer: async(id:string) => {const row=customers.find(c=>c.id===id);assert(row);return structuredClone(row);},
      updateCustomers: async()=>{throw Error("An invitation must never convert or edit an existing Guest profile");},
    }),
    [Modules.EVENT_BUS]: asValue({ async emit() {}, async clearGroupedEvents() {}, async releaseGroupedEvents() {} }),
    [Modules.LOCKING]: asValue({ acquire: async (key: string) => { if (locks.has(key)) throw new Error("locked"); locks.add(key); }, release: async (keys: string | string[]) => { for (const key of [keys].flat()) locks.delete(key); } }),
    [ContainerRegistrationKeys.PG_CONNECTION]: asValue(db), logger: asValue({ info() {}, warn() {}, error() {}, debug() {} }),
  });
  const req = { scope: container, body: { token }, auth_context: { actor_type: "customer", actor_id: "", auth_identity_id: "identity", auth_provider: "emailpass" } } as any;
  const res = { value: null as any, setHeader() {}, json(value: any) { this.value = value; return this; } } as any;
  return { req, res, writes, customer, identity, invitation, locks, customerExists: () => customers.some(c=>c.id==="created"), account:()=>customers.find(c=>c.id==="created"), customers };
}
test("invitation claim requires a native unregistered identity and strict token-only input", async () => {
  for (const overrides of [{ auth_context: undefined }, { auth_context: { actor_type: "customer", actor_id: "existing", auth_identity_id: "identity" } }, { body: { token, email: "forged@example.test" } }, { body: { token: "bad" } }]) {
    const f = fixture(); Object.assign(f.req, overrides);
    await assert.rejects(claimCompanyInvitation(f.req, f.res)); assert.deepEqual(f.writes, []);
  }
});
test("claim creates a distinct native account and leaves the same-email Guest and its history unchanged", async () => {
  const f = fixture(); const original=structuredClone(f.customer);await claimCompanyInvitation(f.req, f.res);
  assert.deepEqual(f.res.value, { customer: { id: "created", email: "invited@example.test" }, claimed: true });
  assert.deepEqual(f.customer,original);assert.equal(f.account().has_account,true);assert.equal(f.identity.app_metadata.customer_id,"created");assert.deepEqual(f.writes,["create","metadata"]);
  assert.equal(f.invitation.status, "pending"); assert.equal(f.locks.size, 0);
});
test("claim refuses wrong stored email, bound accounts and multi-provider identities before mutation", async () => {
  for (const options of [{ wrongEmail: true }, { bound: true }, { account: true }, { multipleProviders: true }]) {
    const f = fixture(options); await assert.rejects(claimCompanyInvitation(f.req, f.res)); assert.deepEqual(f.writes, []);
  }
});
test("expired and revoked invitation secrets cannot claim a native identity", async () => {
  for (const status of ["revoked", "accepted", "expired"]) {
    const f = fixture(); f.invitation.status = status;
    await assert.rejects(claimCompanyInvitation(f.req, f.res)); assert.deepEqual(f.writes, []);
  }
  const f = fixture(); f.invitation.expires_at = new Date(0);
  await assert.rejects(claimCompanyInvitation(f.req, f.res)); assert.deepEqual(f.writes, []);
});
test("native metadata failure rolls back only the new account and preserves the Guest", async () => {
  const f = fixture({ metadataFailure: true }); await assert.rejects(claimCompanyInvitation(f.req, f.res), (error: any) => { assert.match(error.message, /metadata write refused/); return true; });
  assert.equal(f.customer.has_account, false); assert.equal(f.identity.app_metadata.customer_id, undefined);
  assert.equal(f.invitation.status, "pending"); assert.equal(f.locks.size, 0);
});
test("late validation failure compensates only the new account and its owned binding", async () => {
  const f = fixture({ finalFailure: true }); await assert.rejects(claimCompanyInvitation(f.req, f.res), (error: any) => { assert.match(error.message, /Company is suspended/); return true; });
  assert.equal(f.customer.has_account, false); assert.equal(f.identity.app_metadata.customer_id, undefined);
  assert.equal(f.invitation.status, "pending");
});
test("two concurrent claims cannot create or bind the same identity twice", async () => {
  const f = fixture(); const second = { ...f.res, value: null };
  const results = await Promise.allSettled([claimCompanyInvitation(f.req, f.res), claimCompanyInvitation(f.req, second)]);
  assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
  assert.equal(f.writes.filter(write => write === "create").length, 1);
  assert.equal(f.identity.app_metadata.customer_id, "created"); assert.equal(f.invitation.status, "pending");
});

test("new invited recipient uses the native account workflow with one Customer and no membership grant", async () => {
  const f = fixture({ noCustomer: true }); await claimCompanyInvitation(f.req, f.res);
  assert.equal(f.res.value.customer.id, "created"); assert.equal(f.identity.app_metadata.customer_id, "created");
  assert.equal(f.account().has_account, true); assert.equal(f.invitation.status, "pending");
  assert.equal(f.writes.filter(write => write === "create").length, 1);
});
test("native new account creation is compensated when metadata binding fails", async () => {
  const f = fixture({ noCustomer: true, metadataFailure: true });
  await assert.rejects(claimCompanyInvitation(f.req, f.res));
  assert.equal(f.customerExists(), false); assert.equal(f.identity.app_metadata.customer_id, undefined);
  assert.equal(f.invitation.status, "pending"); assert.equal(f.writes.filter(write => write === "delete").length, 1);
});

test("claim compensation never erases a concurrent native Customer binding or unrelated metadata", async () => {
  for (const noCustomer of [false, true]) {
    const f = fixture({ concurrentBinding: true, noCustomer });
    await assert.rejects(claimCompanyInvitation(f.req, f.res));
    assert.deepEqual(f.identity.app_metadata, { customer_id: "concurrent-customer", merchant_note: "preserved" });
    assert.equal(f.invitation.status, "pending");
    if (noCustomer) assert.equal(f.customerExists(), false);
    else assert.equal(f.customer.has_account, false);
  }
});
test("late failure after native new account success uses parent ownership-aware cleanup", async () => {
  const f = fixture({ noCustomer: true, finalFailure: true });
  await assert.rejects(claimCompanyInvitation(f.req, f.res));
  assert.equal(f.customerExists(), false); assert.equal(f.identity.app_metadata.customer_id, undefined);
  assert.equal(f.invitation.status, "pending");
});

test("an interrupted claim response keeps one native Customer and a pending invitation for login recovery", async () => {
  for (const noCustomer of [false, true]) {
    const f = fixture({ noCustomer });
    f.res.json = () => { throw new Error("response interrupted"); };
    await assert.rejects(claimCompanyInvitation(f.req, f.res), /response interrupted/);
    const writes = [...f.writes], boundId = f.identity.app_metadata.customer_id;
    assert.equal(boundId, f.account()?.id); assert.equal(f.customerExists(), true);
    assert.equal(f.invitation.status, "pending");
    // The old unregistered token must not start another claim/create. The
    // consuming frontend re-authenticates natively to obtain this bound ID.
    await assert.rejects(claimCompanyInvitation(f.req, f.res));
    assert.deepEqual(f.writes, writes); assert.equal(f.identity.app_metadata.customer_id, boundId);
  }
});


test("same-email Guest with a foreign historical auth binding is neither selected nor modified",async()=>{
 const f=fixture({foreignBinding:true});const original=structuredClone(f.customer);
 await claimCompanyInvitation(f.req,f.res);assert.equal(f.res.value.customer.id,"created");assert.deepEqual(f.customer,original);assert.equal(f.identity.app_metadata.customer_id,"created");
});
test("several same-email Guests remain unchanged and never become the new identity",async()=>{
 const f=fixture();f.customers.push({...structuredClone(f.customer),id:"other_guest"});const before=structuredClone(f.customers);
 await claimCompanyInvitation(f.req,f.res);assert.equal(f.res.value.customer.id,"created");assert.deepEqual(f.customers.filter(c=>c.id!=="created"),before);
});
