import { test } from "node:test";
import assert from "node:assert/strict";
import { GET, POST } from "../src/api/store/b2b/approval-policies/route";
function fixture(role = "admin", target = "member") {
  const writes: any[] = [];
  const core = {
    extensions: {
      list: () => [{ id: "mantajs.approvals", placementApproval: true }],
    },
    retrieveCompany: async () => ({ status: "active" }),
    listBuyers: async (f: any) => [
      {
        id: f.id || "self",
        active: true,
        company_id: f.company_id,
        customer_id: f.customer_id || "other",
        role: f.id ? target : role,
      },
    ],
  };
  const service = {
    setPolicy: async (p: any) => writes.push(p),
    listAndCountApprovalPolicies: async (f: any) => [[f], 1],
    spending: async () => ({ orders: [] }),
  };
  const req: any = {
    auth_context: { actor_type: "customer", actor_id: "alex" },
    headers: { "x-manta-company-id": "north" },
    query: {},
    body: {
      mode: "monthly",
      buyer_id: "alice",
      company_id: "south",
      currency_code: "eur",
      limit: "500",
    },
    scope: { resolve: (n: string) => (n === "b2b_core" ? core : service) },
  };
  const res: any = {
    setHeader() {},
    json(v: any) {
      this.data = v;
    },
  };
  return { req, res, writes };
}
test("APP-B8-01 only the selected company's active admin can restrict a member", async () => {
  const { req, res, writes } = fixture();
  await POST(req, res);
  assert.deepEqual(writes, [
    {
      company_id: "north",
      buyer_id: "alice",
      mode: "monthly",
      currency_code: "eur",
      limit: "500",
    },
  ]);
  for (const f of [fixture("member"), fixture("admin", "admin")]) {
    await assert.rejects(POST(f.req, f.res));
    assert.equal(f.writes.length, 0);
  }
});
test("a member only sees their own policy and no team spending", async () => {
  const { req, res } = fixture("member");
  await GET(req, res);
  assert.equal(res.data.spending, undefined);
  assert.equal(res.data.policies[0].buyer_id, "self");
});
test("reject ambiguous scope and malformed limits", async () => {
  const { req, res, writes } = fixture();
  for (const limit of ["0", "-3", "1e4", "", 3]) {
    req.body.limit = limit;
    await assert.rejects(POST(req, res));
  }
  req.body.limit = "25";
  req.headers = {};
  await assert.rejects(POST(req, res));
  assert.equal(writes.length, 0);
});
test("an installation missing the checkout extension cannot save ineffective rules", async () => {
  const { req, res, writes } = fixture();
  req.scope.resolve("b2b_core").extensions = { list: () => [] };
  await assert.rejects(POST(req, res), /checkout extension/);
  assert.equal(writes.length, 0);
});
