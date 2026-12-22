import assert from "node:assert/strict";
import test from "node:test";
import { lifecyclePatch, lifecycleOf, lifecycleView, isStoreVisible } from "../../src/negotiation/lib/lifecycle";
import { planInitialFollowup, adminFollowupView } from "../../src/negotiation/lib/followup";
const now = new Date("2026-11-23T10:00:00Z");
const draft = {id:"p", company_id:"c", origin:"merchant", status:"draft", revision:1};
test("private preparation has no CRM action or Store visibility", () => {
 const p={...draft,...lifecyclePatch(null,draft,{now})};
 assert.equal(p.stage,"preparation"); assert.equal(p.engaged_at,null); assert.equal(isStoreVisible(p),false);
 const init=planInitialFollowup(p,{type:"user",id:"u"},{now})!;
 assert.equal(init.patch.follow_up_state,"inactive"); assert.equal(init.patch.follow_up_action,null);
 assert.deepEqual(adminFollowupView({...p,...init.patch}).allowed_actions,[]);
});
test("publication engages once, revisions preserve shared snapshot and engagement", () => {
 const pub={...draft,status:"published",published_snapshot:{revision:1}};
 const first={...pub,...lifecyclePatch(draft,pub,{now,fact:"published"})};
 assert.equal(first.stage,"negotiation"); assert.ok(first.engaged_at); assert.equal(first.engaged_at.toISOString(),now.toISOString());
 const edit={...first,status:"draft",revision:2};
 assert.deepEqual(lifecyclePatch(first,edit,{now:new Date("2026-11-24"),fact:"revision_changed"}),{stage:"negotiation",engaged_at:now});
 assert.equal(isStoreVisible(edit),true); assert.equal(lifecycleView(edit).revision_in_progress,true);
 assert.deepEqual(Object.keys(lifecycleView(edit)).sort(),["engaged_at","revision_in_progress","stage"]);
});
test("customer requests engage; rejected proposals reopen in negotiation; confirmed stays ordered",()=>{
 const request={...draft,origin:"customer",status:"requested"};
 assert.equal(lifecyclePatch(null,request,{now}).stage,"negotiation");
 assert.equal(lifecycleOf({...draft,status:"customer_rejected"}).stage,"closed");
 const old={...draft,stage:"closed",engaged_at:now};
 assert.equal(lifecyclePatch(old,draft,{now}).stage,"negotiation");
 assert.equal(lifecyclePatch({...old,status:"confirmed"},draft,{now}).stage,"ordered");
});
test("legacy inference never invents an engagement time",()=>{
 assert.equal(lifecycleOf({...draft,history:[{action:"confirmed",created_at:now.toISOString()}]}).engaged_at,null);
 assert.deepEqual(lifecycleOf({...draft,published_snapshot:{items:[]}}),{stage:"negotiation",engaged_at:null});
 assert.equal(lifecycleOf({...draft,history:[{action:"published",at:now.toISOString()}]}).engaged_at?.toISOString(),now.toISOString());
});
