import { test } from "node:test";
import assert from "node:assert/strict";
import { GET, POST } from "../src/api/store/b2b/approvals/[id]/route";

function fixture(
  overrides: Record<string, unknown> = {},
  latest = "req",
  state = "open",
  completed = false,
  paying = false,
) {
  const data = {
    id: "req",
    company_id: "north",
    buyer_id: "buyer",
    customer_id: "alice",
    cart_id: "first",
    snapshot: {},
    status: "rejected",
    ...overrides,
  };
  const core = {
    extensions: {
      list: () => [{ id: "mantajs.approvals", placementApproval: true }],
    },
    retrieveCompany: async () => ({
      id: "north",
      status: "active",
      currency_code: "eur",
    }),
    listBuyers: async () => [
      {
        id: "buyer",
        active: true,
        company_id: "north",
        customer_id: "alice",
        role: "member",
      },
    ],
    listCartContexts: async () => [{ company_id: "north", cart_id: "first" }],
    getPurchaseState: async () => ({ state }),
    listCheckoutAttempts: async () => (paying ? [{}] : []),
  };
  const services: any = {
    b2b_core: core,
    customer: { retrieveCustomer: async () => ({ id: "alice" }) },
    query: {
      graph: async ({ filters }: any) => {
        assert.equal(filters.id, "first");
        return {
          data: [
            {
              id: "first",
              currency_code: "eur",
              completed_at: completed ? new Date() : null,
            },
          ],
        };
      },
    },
    approval: {
      listApprovals: async (filters: any, config: any) => {
        if (filters.id) return [{ id: data.id, data }];
        assert.deepEqual(filters, { cart_id: "first", company_id: "north" });
        assert.equal(config.order.created_at, "DESC");
        return [{ id: latest }];
      },
    },
  };
  const req: any = {
    auth_context: { actor_type: "customer", actor_id: "alice" },
    headers: { "x-manta-company-id": "north" },
    params: { id: "req" },
    scope: { resolve: (name: string) => services[name] },
  };
  const res: any = {
    setHeader() {},
    json(v: any) {
      this.data = v;
    },
  };
  return { req, res, core };
}
test("only the requester may edit the latest returned open cart, independently of the current shopping cart", async () => {
  for (const status of ["rejected", "invalidated"]) {
    const { req, res } = fixture({ status });
    await GET(req, res);
    assert.equal(res.data.approval.can_edit, true);
  }
  for (const { req, res } of [
    fixture({}, "new"),
    fixture({}, "req", "held"),
    fixture({}, "req", "transferred"),
    fixture({}, "req", "open", true),
    fixture({}, "req", "open", false, true),
    fixture({ buyer_id: "another" }),
    fixture({ status: "approved" }),
    fixture({ status: "pending" }),
    fixture({ consumed_order_id: "order" }),
    fixture({ reservation_id: "hold" }),
    fixture({ snapshot: { acceptance_id: "accepted" } }),
  ]) {
    await GET(req, res);
    assert.equal(res.data.approval.can_edit, false);
  }
});
test("approval decisions reject obsolete assignment fields", async () => {
  const { req, res, core } = fixture();
  core.listBuyers = async () => [
    {
      id: "admin",
      active: true,
      company_id: "north",
      customer_id: "alice",
      role: "admin",
    },
  ];
  req.body = { status: "approved", checkout_customer_id: "other" };
  await assert.rejects(POST(req, res), /Unexpected approval decision field/);
});
