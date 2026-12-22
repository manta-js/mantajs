import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import {
  generatePublishedOfferDocument,
  type GeneratePublishedOfferDocumentInput,
} from "../lib/document-integration";
const mantaGeneratePublishedOfferDocumentFileStep = createStep(
  "manta-generate-published-offer-document-file",
  async (input: GeneratePublishedOfferDocumentInput, { container }) =>
    new StepResponse(await generatePublishedOfferDocument(container, input)),
);
const mantaGeneratePublishedOfferDocumentWorkflow = createWorkflow(
  "manta-generate-published-offer-document",
  (input: GeneratePublishedOfferDocumentInput) =>
    new WorkflowResponse(mantaGeneratePublishedOfferDocumentFileStep(input)),
);
export const generatePublishedOfferDocumentWorkflow =
  mantaGeneratePublishedOfferDocumentWorkflow;
