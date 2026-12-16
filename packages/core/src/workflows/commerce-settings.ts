import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import {
  writeCommerceMode,
  type CommerceMode,
} from "../lib/commerce-settings";

const b2bWriteCommerceMode = createStep(
  "b2b-write-commerce-mode",
  async (input: { mode: CommerceMode }, { container }) => {
    await writeCommerceMode(container.resolve("b2b_core"), input.mode);
    return new StepResponse(null);
  },
);

/** Store-wide Admin commerce mode. Checkout rights are not affected. */
export const updateCommerceSettingsWorkflow = createWorkflow(
  // eslint-disable-next-line @medusajs/workflow-id-matches-export-or-filename -- Stable public workflow ID mirrors the other persisted B2B commands.
  "b2b-update-commerce-settings",
  (input: { mode: CommerceMode }) =>
    new WorkflowResponse(b2bWriteCommerceMode(input)),
);
