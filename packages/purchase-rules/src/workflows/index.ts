import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import {
  writeMinimum,
  type WriteMinimumInput,
  evaluateCartMinimum,
} from "../lib/runtime";
const purchaseRulesWriteMinimumStep = createStep(
  "purchase-rules-write-minimum",
  async (input: WriteMinimumInput, { container }) =>
    new StepResponse(await writeMinimum(container, input)),
);
/** Append-only audit is retained on downstream failure; retries use request_key. */
export const setPurchaseMinimumWorkflow = createWorkflow(
  "set-purchase-minimum",
  (input: WriteMinimumInput) =>
    new WorkflowResponse(purchaseRulesWriteMinimumStep(input)),
);
const purchaseRulesEvaluateCartStep = createStep(
  "purchase-rules-evaluate-cart",
  async (input: { cart_id: string; company_id: string }, { container }) =>
    new StepResponse(
      await evaluateCartMinimum(container, input.cart_id, input.company_id),
    ),
);
/** Read-only privileged backend facade; not an HTTP authorization boundary. */
export const evaluatePurchaseMinimumWorkflow = createWorkflow(
  "evaluate-purchase-minimum",
  (input: { cart_id: string; company_id: string }) =>
    new WorkflowResponse(purchaseRulesEvaluateCartStep(input)),
);

export type { WriteMinimumInput } from "../lib/runtime";
export type { MinimumEvaluation } from "../lib/policy";
