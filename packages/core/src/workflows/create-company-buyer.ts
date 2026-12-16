import type { CompanyRole } from "../lib/company-roles";
import { z } from "@medusajs/framework/zod";
import { createHash } from "node:crypto";
import { acquireLockStep } from "@medusajs/medusa/core-flows";
import { createStep, createWorkflow, StepResponse, transform, WorkflowResponse } from "@medusajs/framework/workflows-sdk";
import { ContainerRegistrationKeys, MedusaContextType, MedusaError, Modules } from "@medusajs/framework/utils";

export type CreateCompanyBuyerInput = {
  company_id: string;
  /** Existing selection supplies its canonical email only. */
  customer_id?: string;
  customer: { email: string };
  actor_id?: string | null;
  role?: CompanyRole;
};
const prepareCompanyBuyerOnboarding = createStep("prepare-company-buyer-onboarding", async (input: CreateCompanyBuyerInput, { container }) => {
  const service = container.resolve<any>("b2b_core");
  await service.retrieveCompany(input.company_id);
  if (!input.actor_id) throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "Merchant actor required");
  // Selecting an existing identity reads only its delivery address. It never
  // grants access or edits the profile; acceptance identifies the actual Buyer.
  const selected = input.customer_id ? await container.resolve(Modules.CUSTOMER).retrieveCustomer(input.customer_id) : null;
  const email = (selected ? selected.email : input.customer.email)?.trim().toLowerCase();
  if (!email || !z.string().email().max(254).safeParse(email).success) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Add a valid email address to this customer before inviting them");
  return new StepResponse({ email });
});
const prepareCompanyBuyerInvitation = createStep("prepare-company-buyer-invitation", async (input: { company_id: string; email: string; actor_id: string; role?: CompanyRole }, { container, context }) =>
  new StepResponse(await container.resolve<any>("b2b_core").issueCompanyInvitation(input.company_id, input.email, input.actor_id, 72, { ...context, __type: MedusaContextType, buyer_role: input.role })),
);
const releaseBuyerEmailLock = createStep("release-buyer-email-lock", async ({ key }: { key: string; result: unknown }, { container }) => {
  try { await container.resolve(Modules.LOCKING).release(key); }
  catch { container.resolve(ContainerRegistrationKeys.LOGGER).warn("Company onboarding processed; email lock will expire after its TTL."); }
  return new StepResponse();
});
/** Admin additions always request the recipient's consent through an expiring
 * invitation, including registered accounts. No Customer or Buyer is created.
 * Privileged approval/import callers keep their independent grant primitive. */
export const createCompanyBuyerWorkflow = createWorkflow(
  { name: "b2b-create-company-buyer", store: false, idempotent: false },
  (input: CreateCompanyBuyerInput) => {
    const key = transform(input, input => "b2b-buyer-email:" + createHash("sha256").update(input.customer_id || input.customer.email.trim().toLowerCase()).digest("hex"));
    acquireLockStep({ key, timeout: 10, ttl: 120, executeOnSubWorkflow: true });
    const prepared = prepareCompanyBuyerOnboarding(input);
    const invitation = prepareCompanyBuyerInvitation(transform({ input, prepared }, ({ input, prepared }) => ({ company_id: input.company_id, email: prepared.email, actor_id: input.actor_id!, role: input.role })));
    const result = transform({ invitation }, ({ invitation }) => ({ mode: "invited" as const, ...invitation }));
    releaseBuyerEmailLock({ key, result });
    return new WorkflowResponse(result);
  },
);
