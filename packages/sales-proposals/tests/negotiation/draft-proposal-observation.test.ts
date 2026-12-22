import assert from "node:assert/strict";
import test from "node:test";
import { draftProposalObservation } from "../../src/negotiation/lib/draft-proposal-observation";
import { isStoreVisible } from "../../src/negotiation/lib/lifecycle";
const draft = { version: 7, b2b_context: { company_id: "company_A" }, draft_management: { path: "/b2b/sales-proposals/proposal_A" } };
const preparation = { id: "proposal_A", company_id: "company_A", revision: 3, origin: "merchant", status: "draft", stage: "preparation", history: [] };
test("merchant observation distinguishes a private preparation without making it visible to its Buyer", () => {
  const before = structuredClone(preparation);
  assert.deepEqual(draftProposalObservation(draft, preparation), { draft_version: 7, proposition: { id: "proposal_A", revision: 3, origin: "merchant", status: "draft", stage: "preparation" } });
  assert.deepEqual(preparation, before);
  assert.equal(isStoreVisible(preparation), false);
  assert.deepEqual(draftProposalObservation(draft, null), { proposition: null, draft_version: 7 });
});
test("available and revised negotiations expose only their installed workspace route", () => {
  const engaged = { ...preparation, stage: "negotiation", published_snapshot: { revision: 2 } };
  assert.equal(draftProposalObservation(draft, engaged).proposition?.path, "/b2b/sales-proposals/proposal_A");
  assert.equal(draftProposalObservation(draft, engaged).proposition?.stage, "negotiation");
  assert.equal(draftProposalObservation({ ...draft, draft_management: { path: "/b2b/quote-requests/proposal_A" } }, { ...engaged, origin: "customer" }).proposition?.path, "/b2b/quote-requests/proposal_A");
  assert.equal(draftProposalObservation({ ...draft, draft_management: undefined }, engaged).proposition?.path, undefined);
  assert.equal(isStoreVisible(engaged), true);
});
test("Company isolation and the workspace's actual preparation gate cannot be bypassed by projection", () => {
  assert.throws(() => draftProposalObservation(draft, { ...preparation, company_id: "foreign_company" }), (error: any) => error.type === "not_found");
  // Historical inferred engagement cannot create a link that the actual global
  // workspace still refuses because its stored stage is preparation.
  const inconsistent = { ...preparation, published_snapshot: { revision: 1 } };
  assert.equal(draftProposalObservation(draft, inconsistent).proposition?.path, undefined);
});
