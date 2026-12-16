import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import ts from 'typescript'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)
const module={exports:{}}
const rechecks=[]
const code=ts.transpileModule(fs.readFileSync(new URL('../src/lib/bank-transfer-access.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
new Function('require','exports','module',code)(id=>id==='@mantajs/core/lib/company-payment-list'?{companyBankSubmissionFilter:scope=>({companyScope:scope}),bankSubmissionScopeFilter:(scope,segment)=>({scope,segment}),assertBankOrderScope:async(scope,order_id,segment)=>{rechecks.push([order_id,segment])}}:id==='@mantajs/core/lib/context'?{core:scope=>scope.resolve('b2b_core'),fail:message=>{throw new Error(message??'Forbidden')},requireCompany:async(scope,company,customer)=>{rechecks.push([company,customer]);if(!scope.active)throw new Error('Buyer revoked')}}:require(id),module.exports,module)
const factory=module.exports.createBankTransferAccess
function fixture(binding,metadata={},owner='alice'){return{active:true,resolve(key){if(key==='b2b_core')return{listCartContexts:async()=>binding?[binding]:[],listOrderContexts:async()=>binding?[binding]:[]};if(key==='query')return{graph:async()=>({data:[{id:'resource',customer_id:owner,metadata}]})};throw new Error(key)}}}
test('application Bank adapter revalidates persisted Company binding and current Buyer every call',async()=>{const scope=fixture({company_id:'company_a'});const adapter=factory(scope);await adapter.assertResourceAccess({customer_id:'alice',resource_type:'order',resource_id:'resource'});assert.deepEqual(rechecks.at(-1),['company_a','alice']);scope.active=false;await assert.rejects(()=>adapter.assertResourceAccess({customer_id:'alice',resource_type:'order',resource_id:'resource'}),/revoked/);scope.active=true;await assert.rejects(()=>adapter.assertResourceAccess({customer_id:'alice',resource_type:'order',resource_id:'resource',company_id:'company_b'}),/Forbidden/)})
test('native personal ownership is checked and orphaned Company attribution never becomes personal',async()=>{const adapter=factory(fixture());await adapter.assertResourceAccess({customer_id:'alice',resource_type:'cart',resource_id:'resource'});await assert.rejects(()=>adapter.assertResourceAccess({customer_id:'bob',resource_type:'cart',resource_id:'resource'}),/Forbidden/);for(const resource_type of ['cart','order'])await assert.rejects(()=>factory(fixture(null,{b2b_context:{company_id:'company_a'}})).assertResourceAccess({customer_id:'alice',resource_type,resource_id:'resource'}),/attribution/)})

test("merchant tracking delegates Company eligibility to the authoritative Core predicate",()=>{const scope=fixture();assert.deepEqual(factory(scope).merchantSubmissionFilter(),{companyScope:scope})})

test("merchant bridge passes each server-selected scope to Core filters and action guards", async () => { const scope=fixture();const bridge=factory(scope).merchantScope;for(const segment of ["personal","company"]){assert.deepEqual(bridge.submissionFilter(segment),{scope,segment});await bridge.assertOrderScope({order_id:"order_bound",segment});assert.deepEqual(rechecks.at(-1),["order_bound",segment]);}})
