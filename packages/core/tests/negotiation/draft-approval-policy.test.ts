import assert from "node:assert/strict";
import test from "node:test";
import { requiredDraftApprovalProviders, hasRequiredDraftApprovalReceipts } from "../../src/negotiation/lib/draft-placement";

test("new Member attempts without Approvals do not need a receipt", () => {
 const attempt = { role: "employee", receipts: {}, approval_provider_ids: { version: 1, ids: [] } };
 assert.deepEqual(requiredDraftApprovalProviders(attempt), []);
 assert.equal(hasRequiredDraftApprovalReceipts(attempt), true);
});
test("initial approval obligations survive plugin removal and unrelated receipts", () => {
 const attempt = { role: "employee", receipts: { rules: {} }, approval_provider_ids: { version: 1, ids: ["mantajs.approvals"] } };
 assert.equal(hasRequiredDraftApprovalReceipts(attempt), false);
 assert.equal(hasRequiredDraftApprovalReceipts({ ...attempt, receipts: { ...attempt.receipts, "mantajs.approvals": {} } }), true);
});
test("legacy Member attempts remain fail closed without rewriting receipts or hashes", () => {
 const attempt = { role: "employee", receipts: { "mantajs.approvals": { id: "hold" } }, authority_hash: "old" };
 assert.deepEqual(requiredDraftApprovalProviders(attempt), ["mantajs.approvals"]);
 assert.equal(hasRequiredDraftApprovalReceipts(attempt), true);
 assert.equal(hasRequiredDraftApprovalReceipts({ role: "employee", receipts: { unrelated: {} } }), false);
 assert.equal(attempt.authority_hash, "old");
});
test("malformed approval requirements cannot authorize a payment", () => {
 for (const approval_provider_ids of [{version:2,ids:[]},{version:1,ids:[null]},{version:1,ids:["x","x"]}]) {
  assert.equal(hasRequiredDraftApprovalReceipts({ role: "employee", receipts:{}, approval_provider_ids }), false);
 }
});
