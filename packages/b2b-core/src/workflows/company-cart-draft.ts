import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import {
  prepareCompanyCartDraft,
  type PrepareCompanyCartDraftInput,
} from "../lib/cart-draft";
const b2bPrepareCartDraft = createStep(
  "b2b-prepare-cart-draft",
  async (input: PrepareCompanyCartDraftInput, { container }) =>
    new StepResponse(await prepareCompanyCartDraft(container, input)),
);
/** Storage journal makes retries safe. Completed preparations are not auto-deleted on compensation. */
export const b2bPrepareCompanyCartDraftWorkflow = createWorkflow(
  "b2b-prepare-company-cart-draft",
  (input: PrepareCompanyCartDraftInput) =>
    new WorkflowResponse(b2bPrepareCartDraft(input)),
);

export { b2bPrepareCompanyCartDraftWorkflow as prepareCompanyCartDraftWorkflow };
