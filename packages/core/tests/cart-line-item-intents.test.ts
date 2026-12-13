import assert from "node:assert/strict";
import { test } from "node:test";
import { executeCartLineItemIntent as coreExecute, type CartLineItemIntentInput } from "../src/lib/cart-line-item-intents";
import { executeCartLineItemIntent as nativeExecute } from "../../create-manta-app/application/apps/backend/src/lib/cart-line-item-intents";

const input: CartLineItemIntentInput = {
  schema_version: 1, intent_id: "9ef815d4-0b4d-40e6-a3dd-205ba2bac643", cart_id: "cart_current", actor_id: "customer_current",
  scope: { type: "company", company_id: "company_current" }, items: [{ variant_id: "variant_current", quantity: 2 }],
};
const stored = (payload: unknown, state = "done") => ({ state, context: { data: { payload } } });
function fixture(options: { before?: any; after?: any; ack?: any; memory?: boolean; noDefaultLock?: boolean; readError?: Error } = {}) {
  let entry = options.before; const runs: any[] = [];
  const engine = {
    async retrieveWorkflowExecution() {
      if (options.readError) throw options.readError;
      if (!entry) throw Object.assign(new Error("Native execution not found"), { type: "not_found" });
      return entry;
    },
    async run(workflowId: string, value: any) {
      runs.push({ workflowId, ...value }); entry = options.after ?? stored(value.input);
      return { acknowledgement: options.ack ?? { hasFinished: true, hasFailed: false } };
    },
  };
  const configuration = { modules: {
    workflows: { resolve: options.memory ? "@medusajs/medusa/workflow-engine-inmemory" : "@medusajs/medusa/workflow-engine-redis", options: { redis: { redisUrl: "redis://private-configuration/0" } } },
    locking: { resolve: "@medusajs/medusa/locking", options: { providers: [{ resolve: "@medusajs/medusa/locking-redis", is_default: !options.noDefaultLock, options: { redisUrl: "redis://private-configuration/0" } }] } },
  } };
  const scope: any = { hasRegistration: () => true, resolve: (key: string) => key === "configModule" ? configuration : engine };
  return { scope, runs };
}
const unavailable = (error: any) => error.status === 503 && error.code === "cart_intent_unavailable";
const conflict = (error: any) => error.status === 409 && error.code === "cart_intent_conflict";
for (const [label, execute] of [["Core", coreExecute], ["native backend without Core", nativeExecute]] as const) {
  test(`${label}: a completed native acknowledgement confirms this exact intent`, async () => {
    const f = fixture(); assert.deepEqual(await execute(f.scope, "public-workflow", input), { intent_id: input.intent_id, status: "completed" });
    assert.equal(f.runs.length, 1); assert.equal(f.runs[0].workflowId, "public-workflow"); assert(f.runs[0].transactionId.includes(input.intent_id));
  });
  test(`${label}: an unfinished native acknowledgement is pending, never completed`, async () => {
    const f = fixture({ ack: { hasFinished: false, hasFailed: false } });
    assert.deepEqual(await execute(f.scope, "public-workflow", input), { intent_id: input.intent_id, status: "pending" });
  });
  test(`${label}: an existing non-done receipt stays unconfirmed without rerunning the engine`, async () => {
    for (const state of ["not_started", "invoking", "failed", "reverted"]) {
      const f = fixture({ before: stored(input, state) });
      assert.deepEqual(await execute(f.scope, "public-workflow", input), { intent_id: input.intent_id, status: "pending" });
      assert.equal(f.runs.length, 0, "An ambiguous persisted operation must not reapply a delta");
    }
  });
  test(`${label}: a persisted input mismatch refuses before another engine execution`, async () => {
    for (const payload of [{ ...input, cart_id: "cart_foreign" }, { ...input, actor_id: "customer_foreign" }, { ...input, scope: { type: "company", company_id: "company_foreign" } }, { ...input, items: [{ variant_id: "variant_current", quantity: 9 }] }]) {
      const f = fixture({ before: stored(payload) }); await assert.rejects(execute(f.scope, "public-workflow", input), conflict); assert.equal(f.runs.length, 0);
    }
  });
  test(`${label}: an initial race must recheck the winning stored input after run`, async () => {
    const f = fixture({ after: stored({ ...input, items: [{ variant_id: "variant_current", quantity: 9 }] }) });
    await assert.rejects(execute(f.scope, "public-workflow", input), conflict); assert.equal(f.runs.length, 1);
  });
  test(`${label}: persisted binding comparison ignores object key order`, async () => {
    const f = fixture({ before: stored({ items: input.items, scope: input.scope, actor_id: input.actor_id, cart_id: input.cart_id, intent_id: input.intent_id, schema_version: 1 }) });
    assert.deepEqual(await execute(f.scope, "public-workflow", input), { intent_id: input.intent_id, status: "completed" });
  });
  test(`${label}: missing stored payload cannot be announced as completed`, async () => {
    const f = fixture({ before: { state: "done", context: {} } }); await assert.rejects(execute(f.scope, "public-workflow", input), unavailable); assert.equal(f.runs.length, 0);
  });
  test(`${label}: in-memory or unconfigured distributed locking fails closed`, async () => {
    for (const options of [{ memory: true }, { noDefaultLock: true }]) { const f = fixture(options); await assert.rejects(execute(f.scope, "public-workflow", input), unavailable); assert.equal(f.runs.length, 0); }
  });
  test(`${label}: an execution read failure never becomes an absent receipt`, async () => {
    const failure = new Error("Actual storage failure"), f = fixture({ readError: failure }); await assert.rejects(execute(f.scope, "public-workflow", input), error => error === failure); assert.equal(f.runs.length, 0);
  });
  test(`${label}: failed or malformed acknowledgements cannot confirm an operation`, async () => {
    const failed = fixture({ ack: { hasFinished: true, hasFailed: true } });
    await assert.rejects(execute(failed.scope, "public-workflow", input), (error: any) => error.status === 409 && error.code === "cart_intent_failed");
    const malformed = fixture({ ack: {} }); await assert.rejects(execute(malformed.scope, "public-workflow", input), unavailable);
  });
}
