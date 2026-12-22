import assert from "node:assert/strict";
import { test } from "node:test";
import {
  nativeNegotiationOperation,
  nativeNegotiationHandlers,
} from "../../src/negotiation/lib/native-api";

test("native detail and changes reads overlap without a financial lease and retain ownership checks", async () => {
  let entered = 0;
  let release!: () => void;
  const both = new Promise<void>((resolve) => {
    release = resolve;
  });
  const previous = [
    nativeNegotiationHandlers.orders.GET,
    nativeNegotiationHandlers["orders/changes"].GET,
  ];
  const read = async (_req: any, res: any) => {
    entered++;
    if (entered === 2) release();
    await both;
    return res.json({ order: { id: "order_native" } });
  };
  nativeNegotiationHandlers.orders.GET = read;
  nativeNegotiationHandlers["orders/changes"].GET = read;
  const scope = {
    resolve(key: string) {
      if (key === "b2b_proposition_management")
        return {
          negotiationFeatures: new Set(["quotation", "sales-proposals"]),
          retrieveProposition: async () => ({
            id: "proposal",
            origin: "merchant",
            company_id: "company",
            draft_order_id: "order_native",
            revision: 2,
          }),
        };
      if (key === "b2b_core")
        return {
          listOrderContexts: async () => [{ company_id: "company" }],
          retrieveCompany: async () => ({ id: "company" }),
        };
      if (key === "query")
        return {
          graph: async () => ({
            data: [{ id: "order_native", is_draft_order: true }],
          }),
        };
      throw new Error(`Read attempted write infrastructure: ${key}`);
    },
  };
  const req = (id = "order_native") =>
    ({
      method: "GET",
      auth_context: { actor_type: "user", actor_id: "merchant" },
      params: { id, negotiation_id: "proposal" },
      scope,
      query: {},
    }) as any;
  const res = () =>
    ({
      setHeader() {},
      json(value: any) {
        return value;
      },
    }) as any;
  try {
    const values = await Promise.all([
      nativeNegotiationOperation("orders")(req(), res()),
      nativeNegotiationOperation("orders/changes")(req(), res()),
    ]);
    assert.equal(entered, 2);
    for (const value of values) {
      assert.equal(value.proposition_revision, 2);
      assert.equal(value.order.company_id, "company");
    }
    await assert.rejects(
      nativeNegotiationOperation("orders")(req("foreign_order"), res()),
      /Company negotiation draft not found|Company negotiation|Company negotiation draft|Company.*draft not found/,
    );
  } finally {
    nativeNegotiationHandlers.orders.GET = previous[0];
    nativeNegotiationHandlers["orders/changes"].GET = previous[1];
  }
});

test("public message pagination reads do not contend for a financial lease", async () => {
  const { quoteMessage } = await import("../../src/negotiation/lib/api.ts");
  let entered = 0;
  let release!: () => void;
  const both = new Promise<void>((resolve) => {
    release = resolve;
  });
  const scope = {
    resolve(key: string) {
      if (key === "b2b_core")
        return { retrieveCompany: async () => ({ id: "company" }) };
      if (key === "b2b_proposition_management")
        return {
          negotiationFeatures: new Set(["quotation", "sales-proposals"]),
          retrieveProposition: async () => ({
            id: "proposal",
            origin: "merchant",
            company_id: "company",
            revision: 2,
          }),
          listAndCountQuoteMessages: async () => {
            if (++entered === 2) release();
            await both;
            return [[{ id: "message", text: "Synthetic public message" }], 1];
          },
        };
      throw new Error(`Read attempted write infrastructure: ${key}`);
    },
  };
  const req = () =>
    ({
      method: "GET",
      originalUrl: "/admin/b2b/companies/company/quotes/proposal/messages",
      params: { company_id: "company", proposition_id: "proposal" },
      query: {},
      scope,
    }) as any;
  const responses: { count: number }[] = [];
  const res = () =>
    ({
      json(value: { count: number }) {
        responses.push(value);
        return this;
      },
    }) as any;
  await Promise.all([
    quoteMessage(req(), res()),
    quoteMessage(req(), res()),
  ]);
  assert.equal(entered, 2);
  assert.deepEqual(
    responses.map((result) => result.count),
    [1, 1],
  );
});
