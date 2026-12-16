import assert from "node:assert/strict";
import test from "node:test";
import { companyDraftManagement } from "../src/lib/draft-management";
const scope = (rows: unknown[], features = ["sales-proposals", "quotation"]) => ({ hasRegistration: () => true, resolve: () => ({ negotiationFeatures: new Set(features), listPropositions: async (filter: any, config: any) => { assert.equal(filter.draft_order_id,"draft"); assert.equal(config.take,1); return rows; } }) }) as any;
test("preparatory ownership hides delete/convert without locking normal draft edits",async()=>{
  assert.deepEqual(await companyDraftManagement(scope([{id:"p/a",company_id:"company",origin:"merchant",stage:"preparation"}]),"draft","company"),{sales_proposals_enabled:true,bound:true,locked:false,path:"/b2b/sales-proposals/p%2Fa"});
});
test("negotiated drafts use their own installed facade; foreign bindings never disclose links",async()=>{
  assert.deepEqual(await companyDraftManagement(scope([{id:"p",company_id:"company",origin:"customer",stage:"negotiation"}]),"draft","company"),{sales_proposals_enabled:true,bound:true,locked:true,path:"/b2b/quote-requests/p"});
  assert.deepEqual(await companyDraftManagement(scope([{id:"foreign",company_id:"other",origin:"merchant",stage:"preparation"}]),"draft","company"),{sales_proposals_enabled:true,bound:true,locked:true});
  assert.deepEqual(await companyDraftManagement(scope([{id:"p",company_id:"company",origin:"merchant",stage:"negotiation"}],[]),"draft","company"),{bound:true,locked:true});
});
test("unbound drafts and missing optional management keep native behavior",async()=>{
  assert.deepEqual(await companyDraftManagement(scope([]),"draft","company"),{sales_proposals_enabled:true});
  assert.equal(await companyDraftManagement(scope([], []),"draft","company"),undefined);
  assert.equal(await companyDraftManagement({hasRegistration:()=>false} as any,"draft","company"),undefined);
});
