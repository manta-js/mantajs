import { z } from "@medusajs/framework/zod";
import { createHash } from "node:crypto";
import { acquireLockStep } from "@medusajs/medusa/core-flows";
import { createStep, createWorkflow, StepResponse, transform, WorkflowResponse, when } from "@medusajs/framework/workflows-sdk";
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils";
import { grantCompanyBuyerWorkflow } from "./company-buyer";

export type CreateCompanyBuyerInput = {
  company_id: string;
  /** Existing selection is authoritative; never grant a different Customer ID. */
  customer_id?: string;
  customer: { email: string; first_name?: string; last_name?: string; phone?: string };
  actor_id?: string | null;
};
type PreparedCompanyOnboarding =
  | { mode: "granted"; customer_id: string; email: string; already_active: boolean }
  | { mode: "invited"; customer_id: null; email: string; already_active: boolean };
const prepareCompanyOnboarding = createStep("prepare-company-buyer-onboarding", async (input: CreateCompanyBuyerInput, { container }) => {
  const service = container.resolve<any>("b2b_core");
  await service.retrieveCompany(input.company_id);
  if (!input.actor_id) throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "Merchant actor required");
  const normalized = input.customer.email.trim().toLowerCase();
  const customers = container.resolve(Modules.CUSTOMER);
  const matches = input.customer_id
    ? [await customers.retrieveCustomer(input.customer_id)]
    : await customers.listCustomers({ email: { $ilike: normalized.replace(/[\\%_]/g, "\\$&") }, has_account: true }, { take: 2, select: ["id", "email", "has_account"] });
  const registered = matches.filter(customer => customer.has_account === true && (input.customer_id || customer.email?.trim().toLowerCase() === normalized));
  if (registered.length > 1) throw new MedusaError(MedusaError.Types.CONFLICT, "More than one registered account uses this email; select the existing customer explicitly");
  if (registered[0]) {
    const [active] = await service.listBuyers({ company_id: input.company_id, customer_id: registered[0].id, active: true }, { take: 1 });
    return new StepResponse<PreparedCompanyOnboarding>({ mode: "granted", customer_id: registered[0].id, email: registered[0].email, already_active: !!active });
  }
  const email = (input.customer_id ? matches[0]?.email : normalized)?.trim().toLowerCase();
  if (!email || !z.string().email().max(254).safeParse(email).success) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Add a valid email address to this customer before inviting them");
  // Native account registration creates its own Customer. Never precreate a
  // Guest identity or activate its Buyer while preparing this invitation.
  return new StepResponse<PreparedCompanyOnboarding>({ mode: "invited", customer_id: null, email, already_active: false });
});
const prepareCompanyInvitation = createStep("prepare-company-buyer-invitation", async (input: { company_id: string; email: string; actor_id: string }, { container }) =>
  new StepResponse(await container.resolve<any>("b2b_core").issueCompanyInvitation(input.company_id, input.email, input.actor_id, 72)),
);
const releaseBuyerEmailLock = createStep("release-buyer-email-lock", async ({ key }: { key: string; result: unknown }, { container }) => {
  try { await container.resolve(Modules.LOCKING).release(key); }
  catch { container.resolve(ContainerRegistrationKeys.LOGGER).warn("Company onboarding processed; email lock will expire after its TTL."); }
  return new StepResponse();
});
/** Default Admin onboarding. Registered native accounts receive validated access;
 * otherwise a real invitation is issued. Low-level grant remains unchanged for
 * approval/import callers. No supplied names overwrite an existing profile. */
export const createCompanyBuyerWorkflow = createWorkflow(
  // eslint-disable-next-line @medusajs/workflow-id-matches-export-or-filename -- Stable public B2B command ID.
  { name: "b2b-create-company-buyer", store: false, idempotent: false },
  (input: CreateCompanyBuyerInput) => {
    const key = transform(input, input => "b2b-buyer-email:" + createHash("sha256").update(input.customer_id || input.customer.email.trim().toLowerCase()).digest("hex"));
    acquireLockStep({ key, timeout: 10, ttl: 120, executeOnSubWorkflow: true });
    const prepared = prepareCompanyOnboarding(input);
    const buyer = when("registered-company-onboarding", { prepared }, ({ prepared }) => prepared.mode === "granted").then(() =>
      grantCompanyBuyerWorkflow.runAsStep({ input: transform({ input, prepared }, ({ input, prepared }) => ({ company_id: input.company_id, customer_id: prepared.customer_id!, actor_id: input.actor_id, actor_type: "user" as const, origin: "admin" as const })) }),
    );
    const invitation = when("invited-company-onboarding", { prepared }, ({ prepared }) => prepared.mode === "invited").then(() =>
      prepareCompanyInvitation(transform({ input, prepared }, ({ input, prepared }) => ({ company_id: input.company_id, email: prepared.email!, actor_id: input.actor_id! }))),
    );
    const result = transform({ prepared, buyer, invitation }, ({ prepared, buyer, invitation }) => prepared.mode === "granted"
      ? { mode: "granted" as const, buyer, customer: { id: prepared.customer_id!, has_account: true as const }, already_active: prepared.already_active, notice_email_available: !!prepared.email }
      : { mode: "invited" as const, ...invitation });
    releaseBuyerEmailLock({ key, result });
    return new WorkflowResponse(result);
  },
);
