import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { issueInvitation, changeInvitation } from "../src/modules/b2b-core/admission";

// Native transaction-manager/DAL boundaries are fixtures. The Company row lock
// is modelled explicitly to test command ordering; this is not a PG receipt.
const email = "member@example.test";
const actor = { id: "merchant", type: "user" as const };
const expired = (id = "old"): any => ({ id, company_id: "company", email, role: "member", status: "expired", expires_at: new Date(0), token_issued_at: new Date(0), expires_in_hours: 24, created_by: "initial-member", created_by_type: "customer", last_issued_by: "initial-member", last_issued_by_type: "customer", token_hash: `old-hash-${id}` });
const live = (id = "replacement"): any => ({ ...expired(id), status: "pending", expires_at: new Date(Date.now() + 3600000), token_issued_at: new Date() });
function deferred() { let resolve!: () => void; const promise = new Promise<void>(yes => { resolve = yes; }); return { promise, resolve }; }
function fixture(seed: any[], pauseFirstLock = false, settings: any = { registration_mode: "review", invitations_enabled: true, accept_url: "https://example.test/accept" }) {
  const rows = new Map<string, any>(seed.map(row => [row.id, structuredClone(row)]));
  const writes: any[] = [], events: string[] = [], firstAcquired = deferred(), secondAttempted = deferred(), releaseFirst = deferred();
  let lockTail = Promise.resolve(), attempts = 0, sequence = 0;
  const matches = (row: any, filters: any) => Object.entries(filters).every(([key, value]: [string, any]) => {
    if (value && typeof value === "object" && "$ne" in value) return row[key] !== value.$ne;
    if (value && typeof value === "object" && "$gt" in value) return +new Date(row[key]) > +new Date(value.$gt);
    return row[key] === value;
  });
  function transaction(label: string, operation: (owner: any, context: any) => Promise<any>) {
    const context: any = { locked: false, unlock: undefined, transactionManager: { execute: async (sql: string, values: any[]) => {
      if (sql.includes('"b2b_company"') && sql.includes("for update")) {
        const attempt = ++attempts; events.push(`${label}:company-lock-requested`);
        if (attempt === 2) secondAttempted.resolve();
        const previous = lockTail, release = deferred(); lockTail = release.promise;
        await previous; context.locked = true; context.unlock = release.resolve;
        events.push(`${label}:company-locked`);
        if (attempt === 1) { firstAcquired.resolve(); if (pauseFirstLock) await releaseFirst.promise; }
        return [{ id: values[0] }];
      }
      if (sql.includes("pg_advisory_xact_lock")) return []; // isolate Company lock ordering from the broader settings lock
      const row = rows.get(values?.[0]);
      return row ? [{ id: row.id, company_id: row.company_id }] : [];
    } } };
    const assertLocked = () => assert.equal(context.locked, true, "Invitation reads/writes must follow the Company lock");
    const owner: any = { baseRepository_: { serialize: async (row: any) => structuredClone(row) }, __container__: {
      b2bCompanyService: { list: async () => { assertLocked(); return [{ id: "company", status: "active" }]; } },
      b2bAdmissionSettingService: { list: async () => [settings] },
      b2bBuyerService: { list: async () => { assertLocked(); return [{ company_id: "company", customer_id: "member", role: "admin", active: true }]; } },
      b2bCompanyInvitationService: {
        list: async (filters: any, config: any) => { assertLocked(); events.push(`${label}:invitation-read`); const found = [...rows.values()].filter(row => matches(row, filters)); return config.take == null ? found : found.slice(0, config.take); },
        create: async (inputs: any[]) => { assertLocked(); return inputs.map(input => { const row = { id: `new-${++sequence}`, ...input }; rows.set(row.id, row); writes.push(structuredClone(row)); return row; }); },
        update: async (inputs: any[]) => { assertLocked(); return inputs.map(input => { const row = rows.get(input.id); assert(row); Object.assign(row, input); writes.push(structuredClone(input)); return row; }); },
      },
    } };
    return operation(owner, context).finally(() => { if (context.unlock) { events.push(`${label}:transaction-ended`); context.locked = false; context.unlock(); } });
  }
  return { rows, writes, events, transaction, firstAcquired, secondAttempted, releaseFirst };
}
const renew = (id = "old", team = false) => (owner: any, context: any) => changeInvitation(owner, id, "retry", context, team ? { company_id: "company", customer_id: "member" } : undefined, team ? undefined : actor);
const create = (owner: any, context: any) => issueInvitation(owner, "company", " Member@Example.test ", actor.id, 6, context);
const pending = (rows: Map<string, any>) => [...rows.values()].filter(row => row.company_id === "company" && row.email === email && row.status === "pending" && +new Date(row.expires_at) > Date.now());

for (const team of [false, true]) {
  test(`${team ? "member" : "merchant"} cannot renew an expired invitation replaced by another valid link`, async () => {
    const f = fixture([expired(), live()]); const before = structuredClone([...f.rows.values()]);
    await assert.rejects(f.transaction("renew", renew("old", team)), (error: any) => error.type === "conflict");
    assert.deepEqual([...f.rows.values()], before); assert.deepEqual(f.writes, []); assert.equal(pending(f.rows).length, 1);
  });
}

test("reinvite then old-link renewal conflicts without revoking or rotating the new invitation", async () => {
  const old = expired(); old.status = "pending";
  const f = fixture([old]); const replacement = await f.transaction("create", create);
  const active = structuredClone(f.rows.get(replacement.invitation.id));
  assert.equal(f.rows.get("old").status, "expired");
  await assert.rejects(f.transaction("renew", renew()), (error: any) => error.type === "conflict");
  assert.deepEqual(f.rows.get(replacement.invitation.id), active); assert.equal(f.rows.get("old").token_hash, old.token_hash);
  assert.equal(pending(f.rows).length, 1);
});

for (const variant of ["revoked", "accepted", "expired", "different-email", "different-company"] as const) {
  test(`renewal ignores ${variant} links and preserves the renewed invitation's audit and lifetime`, async () => {
    const other = live();
    if (variant === "revoked" || variant === "accepted") other.status = variant;
    if (variant === "expired") other.expires_at = new Date(0);
    if (variant === "different-email") other.email = "other@example.test";
    if (variant === "different-company") other.company_id = "other-company";
    const f = fixture([expired(), other]); const result = await f.transaction("renew", renew());
    assert.equal(result.invitation.created_by, "initial-member"); assert.equal(result.invitation.created_by_type, "customer");
    assert.equal(result.invitation.last_issued_by, actor.id); assert.equal(result.invitation.last_issued_by_type, "user");
    assert.equal(result.invitation.expires_in_hours, 24);
    assert.equal(+new Date(result.invitation.expires_at) - +new Date(result.invitation.token_issued_at), 24 * 3600000);
    assert.deepEqual(f.rows.get(other.id), other); assert.equal(pending(f.rows).length, 1);
  });
}

test("renewal excludes its own pending invitation from the duplicate check", async () => {
  const f = fixture([live("old")]);
  const result = await f.transaction("renew", renew());
  assert.equal(result.invitation.id, "old"); assert.notEqual(result.invitation.token_hash, "old-hash-old"); assert.equal(pending(f.rows).length, 1);
});

for (const first of ["create", "renew"] as const) {
  test(`parallel ${first} then ${first === "create" ? "renew" : "create"} serializes through the same Company lock and leaves one live link`, async () => {
    const old = expired(); old.status = "pending";
    const f = fixture([old], true);
    const firstPromise = f.transaction(first, first === "create" ? create : renew());
    await f.firstAcquired.promise;
    const second = first === "create" ? "renew" : "create";
    const secondPromise = f.transaction(second, second === "create" ? create : renew());
    await f.secondAttempted.promise;
    assert.equal(f.writes.length, 0, "Second operation cannot bypass the held Company lock");
    f.releaseFirst.resolve();
    const results = await Promise.allSettled([firstPromise, secondPromise]);
    assert.equal(results[0].status, "fulfilled"); assert.equal(results[1].status, "rejected");
    assert.equal((results[1] as PromiseRejectedResult).reason.type, "conflict"); assert.equal(pending(f.rows).length, 1);
    assert(f.events.indexOf(`${first}:transaction-ended`) < f.events.indexOf(`${second}:invitation-read`));
  });
}

test("parallel renewal of two expired links serializes and refuses the second live generation", async () => {
  const f = fixture([expired(), expired("other-old")], true);
  const first = f.transaction("first", renew()); await f.firstAcquired.promise;
  const second = f.transaction("second", renew("other-old", true)); await f.secondAttempted.promise;
  f.releaseFirst.resolve(); const results = await Promise.allSettled([first, second]);
  assert.equal(results[0].status, "fulfilled"); assert.equal(results[1].status, "rejected");
  assert.equal((results[1] as PromiseRejectedResult).reason.type, "conflict");
  assert.equal(f.rows.get("other-old").status, "expired"); assert.equal(pending(f.rows).length, 1);
});

test("real module issue and retry resolve ENV independently of null legacy URL without enabling the business flag",async t=>{
 const previous=process.env.MANTA_INVITATION_ACCEPT_URL;process.env.MANTA_INVITATION_ACCEPT_URL="https://connected-store.test/business-invitation";t.after(()=>{if(previous===undefined)delete process.env.MANTA_INVITATION_ACCEPT_URL;else process.env.MANTA_INVITATION_ACCEPT_URL=previous;});
 const settings={registration_mode:"review",invitations_enabled:true,enabled:false,accept_url:null};
 const f=fixture([],false,settings);const issued=await f.transaction("create",create);assert.ok(issued.invitation.id);assert.ok(issued.token);assert.equal(settings.accept_url,null);
 const renewal=fixture([expired()],false,settings);const retried=await renewal.transaction("renew",renew());assert.ok(retried.token);assert.equal(settings.accept_url,null);
 const paused=fixture([],false,{...settings,invitations_enabled:false});await assert.rejects(paused.transaction("create",create),/paused/);assert.deepEqual(paused.writes,[]);
});

const merchantInvite = (recipient: string, role?: "admin" | "member") => (owner: any, context: any) => {
  owner.__container__.b2bBuyerService.list = async () => { assert(context.locked); return []; };
  return issueInvitation(owner, "company", recipient, actor.id, 72, { ...context, buyer_role: role });
};
test("parallel merchant invitations for an empty company reserve a single initial administrator", async () => {
  const f = fixture([], true);
  const first = f.transaction("first", merchantInvite("first@example.test"));
  await f.firstAcquired.promise;
  const second = f.transaction("second", merchantInvite("second@example.test"));
  await f.secondAttempted.promise;
  f.releaseFirst.resolve();
  const roles = (await Promise.all([first, second])).map(result => result.invitation.role);
  assert.deepEqual(roles, ["admin", "member"]);
});
test("expired and revoked links release the initial reservation without changing their role", async () => {
  for (const previous of [expired(), { ...live(), status: "revoked" }, { ...live(), expires_at: new Date(0) }]) {
    const f = fixture([{ ...previous, role: "admin" }]);
    const replacement = await f.transaction("next", merchantInvite("another@example.test"));
    assert.equal(replacement.invitation.role, "admin");
    assert.equal(f.rows.get(previous.id).role, "admin");
  }
});
test("existing companies and team invitations default to Member and preserve explicit grants",async()=>{
  const f=fixture([]);
  assert.equal((await f.transaction("merchant",create)).invitation.role,"member");
  const team=(role?:string)=>(owner:any,context:any)=>issueInvitation(owner,"company",(role??"other")+"@example.test","member",72,{...context,buyer_role:role},"member");
  assert.equal((await f.transaction("team",team())).invitation.role,"member");
  await assert.rejects(f.transaction("explicit", team("admin")), (error: any) => error.type === "forbidden");
  assert.equal((await f.transaction("merchant-admin", merchantInvite("admin@example.test","admin"))).invitation.role,"admin");
  assert.equal((await f.transaction("empty-explicit",merchantInvite("invited@example.test","member"))).invitation.role,"member");
  await assert.rejects(f.transaction("escalation",(owner,context)=>{
    owner.__container__.b2bBuyerService.list=async()=>[{company_id:"company",customer_id:"member",role:"member",active:true}];
    return team("admin")(owner,context);
  }), (error: any) => error.type === "forbidden");
});
