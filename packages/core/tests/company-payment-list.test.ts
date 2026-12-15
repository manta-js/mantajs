import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RawQueryFragment } from '@medusajs/framework/mikro-orm/core';
import { companyPaymentListQuery, listCompanyPayments, companyBankSubmissionFilter, bankSubmissionScopeFilter, assertBankOrderScope } from '../src/lib/company-payment-list';

test('payment filters reject invalid page, status and arbitrary ordering', () => {
  for (const query of [{limit:0},{limit:101},{offset:-1},{status:'received'},{order:'provider_id;drop table payment'},{company_id:''}]) {
    assert.throws(() => companyPaymentListQuery(query));
  }
});
test('search and status filter the same bounded Company payment relation before count and page', async () => {
  const calls: {sql:string,bindings:unknown[]}[]=[];
  const scope={hasRegistration:()=>false, resolve:()=>({raw:async(sql:string,bindings:unknown[])=>{calls.push({sql,bindings});return {rows: sql.includes('count(*)')?[{count:'3'}]:[{id:'pay_company',captured_amount:'12.34',refunded_amount:'0',status:'partially_captured'}]}}})};
  const response:any={setHeader(){},json(value:unknown){this.value=value;return this;}};
  await listCompanyPayments({auth_context:{actor_type:'user',actor_id:'merchant'},scope,query:{q:"A_%'",status:'partially_captured',limit:'20',offset:'20',company_id:'comp_a'}} as any,response);
  assert.equal(response.value.count,3); assert.equal(response.value.offset,20);assert.equal(response.value.payments[0].captured_amount,'12.34');
  assert.equal(calls.length,2);
  for(const call of calls) {
    assert.match(call.sql,/b2b_order_context/);assert.match(call.sql,/is_draft_order = false/);
    assert.match(call.sql,/captures/);assert.match(call.sql,/refunds/);
    assert.match(call.sql,/company_id = \?/);assert.match(call.sql,/status = \?/);
    assert.ok(call.bindings.includes('comp_a'));assert.ok(call.bindings.includes('partially_captured'));
    assert.ok(!call.sql.includes("A_%'"),'search must stay bound');
  }
  assert.deepEqual(calls[1].bindings.slice(-2),[20,20]);
});
test('payment projection refuses customer/API key actors before reading financial data',async()=>{
  let queried=false;const scope={hasRegistration:()=>false,resolve:()=>{queried=true;throw new Error('queried')}};
  for(const auth_context of [{actor_type:'customer',actor_id:'buyer'},{actor_type:'api-key',actor_id:'key'},undefined]) {
    await assert.rejects(listCompanyPayments({auth_context,scope,query:{}} as any,{} as any),/Merchant authentication required/);
  }
  assert.equal(queried,false);
});

test('Bank submission predicate uses persisted Company attribution and confirmed native orders',()=>{
 const filter=companyBankSubmissionFilter({hasRegistration:()=>false} as any);
 const key=Object.keys(filter)[0];const fragment=RawQueryFragment.getKnownFragment(key,false);
 assert.ok(fragment);assert.match(fragment.sql,/b2b_order_context bank_ctx/);assert.match(fragment.sql,/is_draft_order = false/);assert.match(fragment.sql,/bank_ctx\.order_id/);assert.doesNotMatch(fragment.sql,/metadata/);
});

test('personal Bank scope excludes durable Company contexts and pending placements', () => {
  const scope = { hasRegistration: () => false } as any;
  for (const segment of ["personal", "company"] as const) {
    const key = Object.keys(bankSubmissionScopeFilter(scope, segment))[0];
    const fragment = RawQueryFragment.getKnownFragment(key, false)!;
    assert.match(fragment.sql, /b2b_order_context/);
    assert.match(fragment.sql, /is_draft_order = false/);
    if (segment === "personal") { assert.match(fragment.sql, /not /); assert.match(fragment.sql, /b2b_order_placement/); assert.match(fragment.sql, /customer_id is not distinct from/); }
    else assert.doesNotMatch(fragment.sql, /b2b_order_placement/);
  }
});
test('Bank action scope returns not-found for an opposite or missing order before continuing', async () => {
  const calls: unknown[] = [];
  const scope = { hasRegistration: () => false, resolve: () => ({ raw: async (sql: string, bindings: unknown[]) => { calls.push({ sql, bindings }); return { rows: [] }; } }) } as any;
  for (const segment of ["personal", "company"] as const) await assert.rejects(assertBankOrderScope(scope, "order_other_scope", segment), /Bank transfer not found/);
  assert.equal(calls.length, 2);
});
