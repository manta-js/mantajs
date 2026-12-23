// Adapted orchestration from Medusa B2B starter create-approvals/update-approval (MIT).
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import { approvalService } from "../extensions";
import type { Placement, Decision } from "../lib/types";
const mantaCreateApprovalStep = createStep(
  "manta-create-approval",
  async (input: Placement, { container }) =>
    new StepResponse(await approvalService(container).requestApproval(input)),
);
const mantaCreateApprovalsWorkflow = createWorkflow(
  "manta-create-approvals",
  (input: Placement) => new WorkflowResponse(mantaCreateApprovalStep(input)),
);
const mantaUpdateApprovalStep = createStep(
  "manta-update-approval",
  async (input: Decision, { container }) =>
    new StepResponse(await approvalService(container).decideApproval(input)),
);
const mantaUpdateApprovalsWorkflow = createWorkflow(
  "manta-update-approvals",
  (input: Decision) => new WorkflowResponse(mantaUpdateApprovalStep(input)),
);

export {
  mantaCreateApprovalsWorkflow as createApprovalsWorkflow,
  mantaUpdateApprovalsWorkflow as updateApprovalsWorkflow,
};
