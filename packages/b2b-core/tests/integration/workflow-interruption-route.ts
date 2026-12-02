import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { WorkflowManager } from "@medusajs/framework/orchestration";
const {
  completeCompanyCartWorkflow,
  createCompanyOrderWorkflow,
} = require("@mantajs/core/workflows");

/** Disposable consumer fixture only. Never install this route in a deployed app. */
export async function POST(req: any, res: any) {
  assert.equal(process.env.CORE_INTERRUPTION_FIXTURE, "owned-private-runner");
  const {
    kind,
    input,
    transaction_id,
    point,
    fault,
    lost_response,
    operation,
    idempotency_key,
    persist_interceptor,
  } = req.body;
  assert.match(transaction_id, /^proof_[a-z_]+$/);
  const workflow =
    kind === "checkout"
      ? completeCompanyCartWorkflow
      : createCompanyOrderWorkflow;
  const id =
    kind === "checkout"
      ? "b2b-complete-company-cart"
      : "b2b-create-company-order";
  const definition = WorkflowManager.getWorkflow(id);
  const handler = point && definition.handlers_.get(point);
  if (point) assert.ok(handler, `Missing real workflow step ${point}`);
  const invoke = handler?.invoke;
  if (handler)
    handler.invoke = async (args: any) => {
      const db = req.scope.resolve("__pg_connection__");
      const reservations = (
        await db.raw(
          "select id,line_item_id,quantity from reservation_item where deleted_at is null order by id",
        )
      ).rows;
      await fs.writeFile(
        path.join(process.env.RECOVERY_PROOF_DIR!, "BARRIER.json"),
        JSON.stringify({
          point,
          transaction_id,
          pid: process.pid,
          kind,
          reservations,
          idempotency_key: args.metadata.idempotency_key,
          states: args.step.getStates(),
          flow_state: args.transaction.getState(),
          snapshot_bytes: Object.fromEntries(
            Object.entries(args.invoke).flatMap(
              ([name, response]: [string, any]) => {
                const serialized = response?.output?.compensateInput;
                return typeof serialized === "string" &&
                  serialized.startsWith('{"flow":')
                  ? [[name, Buffer.byteLength(serialized)]]
                  : [];
              },
            ),
          ),
        }),
      );
      if (fault) throw Error("Controlled interruption after reservation");
      await new Promise(() => {});
      return invoke(args);
    };
  try {
    const { result, transaction } =
      operation === "retry"
        ? await workflow(req.scope).retryStep({
            idempotencyKey: idempotency_key,
          })
        : await workflow(req.scope).run({
            input,
            context: { transactionId: transaction_id },
          });
    if (lost_response) {
      await fs.writeFile(
        path.join(process.env.RECOVERY_PROOF_DIR!, "BARRIER.json"),
        JSON.stringify({
          point: "committed-before-response",
          transaction_id,
          pid: process.pid,
          kind,
          result,
        }),
      );
      await new Promise(() => {});
    }
    res.json({ result, state: transaction.getState() });
  } finally {
    if (handler && !persist_interceptor) handler.invoke = invoke;
  }
}
