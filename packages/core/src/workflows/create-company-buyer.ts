import { createHash } from "node:crypto";
import { acquireLockStep, createCustomersWorkflow } from "@medusajs/medusa/core-flows";
import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils";
import { grantCompanyBuyerWorkflow } from "./company-buyer";

export type CreateCompanyBuyerInput = {
  company_id: string;
  customer: {
    email: string;
    first_name?: string;
    last_name?: string;
    phone?: string;
  };
  actor_id?: string | null;
};

const prepareNewCompanyBuyer = createStep(
  "prepare-new-company-buyer",
  async (input: CreateCompanyBuyerInput, { container }) => {
    await container.resolve<any>("b2b_core").retrieveCompany(input.company_id);
    const customer = {
      ...input.customer,
      email: input.customer.email.trim().toLowerCase(),
      created_by: input.actor_id ?? null,
    };
    const existing = await container
      .resolve(Modules.CUSTOMER)
      .listCustomers(
        { email: { $ilike: customer.email.replace(/[\\%_]/g, "\\$&") } },
        { take: 1, select: ["id"] },
      );
    if (existing.length)
      throw new MedusaError(
        MedusaError.Types.DUPLICATE_ERROR,
        "This email belongs to an existing customer. Use Add existing customers to associate that account.",
      );
    return new StepResponse(customer);
  },
);

const releaseBuyerEmailLock = createStep(
  "release-buyer-email-lock",
  async (key: string, { container }) => {
    try {
      await container.resolve(Modules.LOCKING).release(key);
    } catch {
      container
        .resolve(ContainerRegistrationKeys.LOGGER)
        .warn("Buyer created; email lock will expire after its TTL.");
    }
    return new StepResponse();
  },
);

/** Customer creation uses Medusa's compensatable native workflow. A rejected
 * membership removes only the newly created identity. Existing identities must
 * be selected explicitly. The lock serializes this endpoint across Companies. */
export const createCompanyBuyerWorkflow = createWorkflow(
  // eslint-disable-next-line @medusajs/workflow-id-matches-export-or-filename -- Stable B2B command ID follows other Company workflows.
  "b2b-create-company-buyer",
  (input: CreateCompanyBuyerInput) => {
    const key = transform(
      input,
      (input) =>
        "b2b-buyer-email:" +
        createHash("sha256")
          .update(input.customer.email.trim().toLowerCase())
          .digest("hex"),
    );
    acquireLockStep({ key, timeout: 10, ttl: 120, executeOnSubWorkflow: true });
    const customer = prepareNewCompanyBuyer(input);
    const customers = createCustomersWorkflow.runAsStep({
      input: { customersData: transform(customer, (customer) => [customer]) },
    });
    const grantInput = transform(
      { input, customers },
      ({ input, customers }) => ({
        company_id: input.company_id,
        customer_id: customers[0].id,
        actor_id: input.actor_id,
        actor_type: "user" as const,
        origin: "admin" as const,
      }),
    );
    const buyer = grantCompanyBuyerWorkflow.runAsStep({ input: grantInput });
    releaseBuyerEmailLock(key);
    return new WorkflowResponse(buyer);
  },
);
