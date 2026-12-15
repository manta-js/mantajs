import test from "node:test";
import assert from "node:assert/strict";
import { createMovementSession, type MovementRequest } from "../src/admin/lib/movement-session";
const draft = { type: "debit", amount: 2, description: "QA recovery" };
const snapshot = (id = "account_a", balance = 10) => ({ account: { id, balance }, movements: ["native-ledger"], count: 1 });
function deferred<T>() { let resolve!: (value: T) => void; let reject!: (reason: unknown) => void; const promise = new Promise<T>((a,b) => {resolve=a;reject=b;}); return { promise, resolve, reject }; }

test("known 409 blocks Submit, reloads account and ledger without POST, then a voluntary confirm uses fresh balance and key", async () => {
  const writes: MovementRequest[] = []; let loads=0, keys=0;
  const session=createMovementSession({ accountId:"account_a", key:()=>`key_${++keys}`, load:async()=>{loads++;return snapshot("account_a",9);}, write:async body=>{writes.push(body);if(writes.length===1)throw Object.assign(new Error("Native 409"),{status:409});} });
  session.seed(snapshot());await assert.rejects(session.submit(draft));assert.equal(session.phase,"conflict");assert.equal(await session.submit(draft),"blocked");assert.equal(writes.length,1);
  assert.deepEqual(await session.reload(),snapshot("account_a",9));assert.equal(loads,1);assert.equal(writes.length,1);assert.equal(session.phase,"ready");
  assert.equal(await session.submit(draft),"submitted");assert.deepEqual(writes.map(row=>[row.idempotency_key,row.expected_balance,row.type,row.amount,row.description]),[["key_1",10,"debit",2,"QA recovery"],["key_2",9,"debit",2,"QA recovery"]]);
});
test("failed reload retains the conflict and draft and cannot submit or rotate key until a successful reload", async()=>{
 let keys=0,writes=0,loads=0;
 const session=createMovementSession({accountId:"account_a",key:()=>String(++keys),load:async()=>{loads++;if(loads===1)throw new Error("offline GET");return snapshot("account_a",7);},write:async()=>{writes++;throw {statusCode:409};}});
 session.seed(snapshot());await assert.rejects(session.submit(draft));await assert.rejects(session.reload());assert.equal(session.phase,"conflict");assert.deepEqual(session.begin(),draft);assert.equal(keys,1);assert.equal(await session.submit(draft),"blocked");assert.equal(writes,1);await session.reload();assert.equal(keys,2);
});
test("uncertain response keeps exact request identity and values, including old expected_balance after a new read",async()=>{
 const writes:MovementRequest[]=[];let keys=0,loads=0;
 const session=createMovementSession({accountId:"account_a",key:()=>String(++keys),load:async()=>{loads++;return snapshot();},write:async body=>{writes.push(body);if(writes.length===1)throw new TypeError("connection lost after server write");}});
 session.seed(snapshot());await assert.rejects(session.submit(draft));assert.equal(session.phase,"uncertain");assert.deepEqual(session.begin(),draft);session.seed(snapshot("account_a",8));assert.equal(await session.reload(),null);assert.equal(loads,0);
 await assert.rejects(session.submit({...draft,amount:3}),/before changing/);assert.equal(writes.length,1);
 assert.equal(await session.submit(draft),"submitted");assert.deepEqual(writes[1],writes[0]);assert.equal(keys,1);
});
test("double submit while a request is unresolved sends one request",async()=>{
 const waiting=deferred<void>();let writes=0;
 const session=createMovementSession({accountId:"account_a",key:()=>"one",load:async()=>snapshot(),write:async()=>{writes++;await waiting.promise;}});session.seed(snapshot());const first=session.submit(draft);assert.equal(await session.submit(draft),"blocked");assert.equal(writes,1);waiting.resolve();assert.equal(await first,"submitted");
});
test("late reload and write results from an old route do not become successful results in the new view",async()=>{
 const pending=deferred<ReturnType<typeof snapshot>>();const old=createMovementSession({accountId:"account_a",key:()=>"old",load:()=>pending.promise,write:async()=>{throw {status:409};}});old.seed(snapshot());await assert.rejects(old.submit(draft));const load=old.reload();old.dispose();pending.resolve(snapshot("account_a",4));assert.equal(await load,null);assert.equal(old.phase,"inactive");
 const write=deferred<void>();const session=createMovementSession({accountId:"account_a",key:()=>"old-post",load:async()=>snapshot(),write:()=>write.promise});session.seed(snapshot());const submitting=session.submit(draft);session.dispose();write.resolve();assert.equal(await submitting,"stale");assert.equal(session.phase,"inactive");
});
test("a mismatched account response cannot unblock conflict recovery",async()=>{
 const session=createMovementSession({accountId:"account_a",key:()=>"key",load:async()=>snapshot("account_b",4),write:async()=>{throw {status:409};}});session.seed(snapshot());await assert.rejects(session.submit(draft));await assert.rejects(session.reload(),/does not match/);assert.equal(session.phase,"conflict");
});
