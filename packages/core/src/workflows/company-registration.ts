import { protectedValidationHook } from "../lib/protected-hook";
import {
  createHook,
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
  transform,
} from "@medusajs/framework/workflows-sdk";
import {
  extensionRegistry,
  hookSnapshot,
  registrationInput,
} from "../lib/extension-runtime";

/** Extension refusals run before the Company and Buyer are written. */
const b2bValidateCompanyRegistration = createStep(
  "b2b-validate-company-registration",
  async (input: any, { container }) => {
    const registration = registrationInput(input);
    await extensionRegistry(container)?.validateRegistration(registration, {
      container,
    });
    return new StepResponse(registration);
  },
);
const b2bRegisterCompany = createStep(
  "b2b-register-company",
  async (input: any, { container }) => {
    const svc = container.resolve<any>("b2b_core");
    // Admission commands are constructed by trusted HTTP adapters, never taken
    // from request JSON. They reuse the existing validation hook and frozen DTO.
    if (input.validate_only) return new StepResponse({ validated: true });
    const company = input.admission_command === "submit"
      ? await svc.submitAdmissionRequest(input.admission_payload, input.customer_id)
      : await svc.registerCompanyForCustomer(input);
    return new StepResponse(company);
  },
);
export const registerCompanyWorkflow = createWorkflow(
  // eslint-disable-next-line @medusajs/workflow-id-matches-export-or-filename -- Persisted workflow ID and public import name must remain compatible with existing executions.
  "b2b-register-company-workflow",
  (input: any) => {
    const registration = b2bValidateCompanyRegistration(input);
    // Single-handler native hook; use the extension registry to compose several.
    // Dedicated frozen snapshot: the `input` written below is never exposed.
    const validateCompanyRegistration = createHook(
      "validateCompanyRegistration",
      {
        registration: transform({ registration }, ({ registration }) =>
          hookSnapshot(registration),
        ),
      },
    );
    return new WorkflowResponse(b2bRegisterCompany(input), {
      hooks: [validateCompanyRegistration],
    });
  },
);

registerCompanyWorkflow.hooks.validateCompanyRegistration = protectedValidationHook(
  registerCompanyWorkflow.hooks.validateCompanyRegistration,
);
