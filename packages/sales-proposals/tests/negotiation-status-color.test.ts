import { test } from "node:test";
import assert from "node:assert/strict";
import { negotiationStatusColor } from "../src/admin/shared/lib/status-color";
test("proposal lifecycle uses the same native badge colors in tables and details", () => {
  for (const [status, color] of Object.entries({ draft: "grey", in_revision: "orange", converted: "green", expired: "orange", requested: "orange", changes_requested: "orange", published: "blue", confirmed: "green", withdrawn: "red", cancelled: "red", customer_rejected: "red", merchant_rejected: "red" })) assert.equal(negotiationStatusColor(status), color);
  assert.equal(negotiationStatusColor("unknown"), "grey");
});
