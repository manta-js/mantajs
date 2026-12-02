import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { asValue } from "@medusajs/framework/awilix";
import {
  createMedusaContainer,
  ContainerRegistrationKeys,
  Modules,
} from "@medusajs/framework/utils";
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import { b2bLinkAppliedDraftPromotionsWorkflow } from "../src/workflows/draft-applied-promotions";

function fixture() {
  const links = new Set(["manual"]);
  const calls: string[] = [];
  const order = {
    id: "draft",
    promotions: [{ id: "manual" }],
    items: [
      {
        adjustments: [
          { promotion_id: "automatic" },
          { promotion_id: "manual" },
          { code: "no-id" },
        ],
      },
      { adjustments: [{ promotion_id: "automatic" }] },
    ],
    shipping_methods: [
      {
        adjustments: [
          { promotion_id: "automatic" },
          { promotion_id: "shipping" },
        ],
      },
    ],
  };
  const container = createMedusaContainer();
  container.register({
    query: asValue({
      graph: async (config: any) => {
        calls.push("query");
        assert.equal(config.entity, "order");
        assert.deepEqual(config.filters, { id: "draft" });
        for (const field of [
          "id",
          "items.adjustments.promotion_id",
          "shipping_methods.adjustments.promotion_id",
          "promotions.id",
        ])
          assert.ok(config.fields.includes(field));
        return {
          data: [{ ...order, promotions: [...links].map((id) => ({ id })) }],
        };
      },
    }),
    [ContainerRegistrationKeys.LINK]: asValue({
      create: async (data: any[]) => {
        calls.push("create");
        for (const link of data) {
          assert.equal(link[Modules.ORDER].order_id, "draft");
          const id = link[Modules.PROMOTION].promotion_id;
          assert.ok(
            !links.has(id),
            "existing or duplicate link must be excluded",
          );
          links.add(id);
        }
      },
      dismiss: async (data: any[]) => {
        calls.push("dismiss");
        for (const link of data)
          links.delete(link[Modules.PROMOTION].promotion_id);
      },
    }),
    logger: asValue({ info() {}, warn() {}, error() {}, debug() {} }),
  });
  return { container, links, calls, order };
}

test("persisted native applied adjustment IDs become deduplicated links, preserving manual promotions and replay", async () => {
  const f = fixture();
  await b2bLinkAppliedDraftPromotionsWorkflow(f.container).run({
    input: { order_id: "draft" },
  });
  assert.deepEqual([...f.links], ["manual", "automatic", "shipping"]);
  assert.deepEqual(f.calls, ["query", "create"]);
  await b2bLinkAppliedDraftPromotionsWorkflow(f.container).run({
    input: { order_id: "draft" },
  });
  assert.deepEqual(f.calls, ["query", "create", "query"]);
});

test("no native applied promotion IDs leaves existing links untouched", async () => {
  const f = fixture();
  f.order.items = [];
  f.order.shipping_methods = [];
  await b2bLinkAppliedDraftPromotionsWorkflow(f.container).run({
    input: { order_id: "draft" },
  });
  assert.deepEqual([...f.links], ["manual"]);
  assert.deepEqual(f.calls, ["query"]);
});

const failAfterLinks = createStep(
  "test-fail-after-applied-promotion-links",
  async (links: any) => {
    if (links.length) throw new Error("injected failure after links");
    return new StepResponse(null);
  },
);
const failedWorkflow = createWorkflow(
  "test-compensate-applied-promotion-links",
  (input: { order_id: string }) => {
    const linked = b2bLinkAppliedDraftPromotionsWorkflow.runAsStep({ input });
    const failed = failAfterLinks(linked);
    return new WorkflowResponse(failed);
  },
);
test("native step compensation removes only newly created links and permits a fresh attempt", async () => {
  const f = fixture();
  const { errors } = await failedWorkflow(f.container).run({
    input: { order_id: "draft" },
    throwOnError: false,
  });
  assert.match(errors[0].error.message, /injected failure after links/);
  assert.deepEqual([...f.links], ["manual"]);
  assert.ok(f.calls.includes("dismiss"));
  await b2bLinkAppliedDraftPromotionsWorkflow(f.container).run({
    input: { order_id: "draft" },
  });
  assert.deepEqual([...f.links], ["manual", "automatic", "shipping"]);
});
