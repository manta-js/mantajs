import assert from "node:assert/strict";
import test from "node:test";

// Connected fixture. Use a disposable seeded backend with Approvals enabled.
// The token must belong to a Member with no access to the second company.
test("installed approvals restrict the queue to the authenticated member's company", async () => {
  const {
    MANTA_TEST_PUBLISHABLE_KEY: key,
    MANTA_TEST_CUSTOMER_TOKEN: token,
    MANTA_TEST_COMPANY_ID: company,
    MANTA_TEST_OTHER_COMPANY_ID: other,
    MANTA_TEST_BUYER_ID: buyer,
    MANTA_TEST_APPROVAL_ID: pending,
  } = process.env;
  assert.ok(key && token && company && other && buyer && pending);
  assert.notEqual(company, other);
  const url = "http://127.0.0.1:9000/store/b2b/approvals?status=pending";
  const headers = {
    "x-publishable-api-key": key,
    "x-manta-company-id": company,
  };
  const anonymous = await fetch(url, { headers, redirect: "error" });
  assert.equal(anonymous.status, 401);
  const member = { ...headers, authorization: "Bearer " + token };
  const response = await fetch(url, { headers: member, redirect: "error" });
  assert.equal(response.status, 200);
  assert.match(
    response.headers.get("cache-control") ?? "",
    /private.*no-store/,
  );
  const { approvals } = await response.json();
  assert.ok(Array.isArray(approvals));
  assert.ok(approvals.some((row) => row.id === pending));
  for (const row of approvals) {
    assert.equal(row.status, "pending");
    assert.equal(row.buyer_id, buyer);
    assert.equal(row.company_id, company);
  }
  const denied = await fetch(url, {
    headers: { ...member, "x-manta-company-id": other },
    redirect: "error",
  });
  assert.ok([403, 404].includes(denied.status));
  assert.equal((await denied.text()).includes(pending), false);
});
