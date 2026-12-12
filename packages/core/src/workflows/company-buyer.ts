import { protectedValidationHook } from "../lib/protected-hook";
import {
  createHook,
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
  transform,
} from "@medusajs/framework/workflows-sdk";
import { MedusaContextType, Modules } from "@medusajs/framework/utils";
import type { B2BBuyerGrantInput } from "../extensions/types";
import {
  buyerGrantInput,
  extensionRegistry,
  hookSnapshot,
} from "../lib/extension-runtime";

/** Privileged backend input. The caller authenticates and authorizes the actor:
 * the Admin buyers route derives `actor_id` from its session, never from JSON. */
export type GrantCompanyBuyerInput = {
  /** Trusted adapter only: run the existing validators without granting. */
  validate_only?: boolean;
  company_id: string;
  customer_id: string;
  actor_id?: string | null;
  actor_type?: "customer" | "user" | "system";
  origin?: "store" | "admin" | "import" | "system" | "legacy";
};

/** Loads the existing Company (any status: a merchant may administer a suspended
 * Company) and the existing native Customer. Missing records refuse here, before
 * any extension callback or hook runs. */
const b2bPrepareCompanyBuyerGrant = createStep(
  "b2b-prepare-company-buyer-grant",
  async (input: GrantCompanyBuyerInput, { container }) => {
    const svc = container.resolve<any>("b2b_core");
    const company = await svc.retrieveCompany(input.company_id);
    const customer = await container
      .resolve<any>(Modules.CUSTOMER)
      .retrieveCustomer(input.customer_id);
    const [active] = await svc.listBuyers(
      { company_id: company.id, customer_id: customer.id, active: true },
      { take: 1 },
    );
    return new StepResponse(
      buyerGrantInput(company, customer, input, !!active),
    );
  },
);

/** Registry callbacks only refuse; they run before the membership is written. */
const b2bValidateCompanyBuyerGrant = createStep(
  "b2b-validate-company-buyer-grant",
  async (grant: B2BBuyerGrantInput, { container }) => {
    await extensionRegistry(container)?.validateBuyerGrant(grant, {
      container,
    });
    return new StepResponse(grant);
  },
);

const b2bGrantCompanyBuyer = createStep(
  "b2b-grant-company-buyer",
  async (input: { grant: B2BBuyerGrantInput; validate_only?: boolean }, { container, context }) => {
    const { grant } = input;
    if (input.validate_only) return new StepResponse({ validated: true });
    // Locked, idempotent; emits b2b.buyer.granted only on a real transition.
    const buyer = await container
      .resolve<any>("b2b_core")
      .grantBuyer(grant.company.id, grant.customer.id, {
        // Native module proxies replace an unbranded @MedusaContext argument
        // with workflow context. Preserve both the native event group and the
        // authenticated provenance; otherwise the committed event is system.
        ...context,
        __type: MedusaContextType,
        actor: grant.actor,
        origin: grant.origin,
      });
    return new StepResponse(buyer);
  },
);

/** Validated Buyer activation used by the Admin buyers route and validation-only
 * before atomic Store invitation acceptance.
 * Self-registration creates its first membership through `registerCompanyWorkflow`
 * (`validateRegistration`), not through this workflow. Direct `grantBuyer` service
 * calls and generated CRUD remain privileged and bypass these validators. */
export const grantCompanyBuyerWorkflow = createWorkflow(
  // eslint-disable-next-line @medusajs/workflow-id-matches-export-or-filename -- Stable public workflow ID mirrors the other persisted B2B commands.
  "b2b-grant-company-buyer",
  (input: GrantCompanyBuyerInput) => {
    const prepared = b2bPrepareCompanyBuyerGrant(input);
    const grant = b2bValidateCompanyBuyerGrant(prepared);
    // Single-handler native hook; use the extension registry to compose several.
    // Dedicated frozen snapshot: the grant step below never reads this copy.
    const validateCompanyBuyerGrant = createHook("validateCompanyBuyerGrant", {
      grant: transform({ grant }, ({ grant }) => hookSnapshot(grant)),
    });
    return new WorkflowResponse(b2bGrantCompanyBuyer(transform({ grant, input }, ({ grant, input }) => ({ grant, validate_only: input.validate_only }))), {
      hooks: [validateCompanyBuyerGrant],
    });
  },
);

grantCompanyBuyerWorkflow.hooks.validateCompanyBuyerGrant = protectedValidationHook(
  grantCompanyBuyerWorkflow.hooks.validateCompanyBuyerGrant,
);
